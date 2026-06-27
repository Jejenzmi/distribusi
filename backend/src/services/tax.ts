import type { Prisma } from "@prisma/client";
import { nextDocNumber } from "../lib/sequence.js";

export const VAT_RATE = 0.11;

/**
 * Generate a Nomor Seri Faktur Pajak (NSFP).
 * Format: TT.SSS-YY.NNNNNNNN  e.g. 04.000-26.00000001
 * TT = transaction code, S = branch status, YY = year, N = serial.
 */
export async function generateNsfp(tx: Prisma.TransactionClient, year = 26, trxCode = "04"): Promise<string> {
  const raw = await nextDocNumber(tx, `NSFP-20${year}`, "X"); // X-00001
  const serial = raw.split("-")[1].padStart(8, "0");
  return `${trxCode}.000-${year}.${serial}`;
}

function esc(s: string | null | undefined): string {
  return String(s ?? "").replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]!));
}

/** NPWP/identitas → hanya digit. */
export function digits(s: string | null | undefined): string {
  return String(s ?? "").replace(/\D/g, "");
}

/** Rupiah selalu bilangan bulat di XML Coretax (sesuai sample resmi). */
const money = (n: number) => String(Math.round(Number(n) || 0));
const qtyStr = (n: number) => String(Number(n) || 0);
const isoDate = (d: Date) => new Date(d).toISOString().slice(0, 10);

export interface XmlLine {
  opt?: "A" | "B"; // A = Barang, B = Jasa
  code?: string; // kode barang/jasa Coretax (default 000000)
  name: string;
  unit: string; // kode satuan Coretax (UM.xxxx)
  price: number;
  qty: number;
  discount?: number;
  taxBase: number; // DPP = harga×qty − diskon
  vatRate: number; // mis. 11 atau 12
  vat: number;
}

export interface XmlInvoice {
  date: Date;
  opt?: string; // Normal | Replacement
  trxCode: string; // 01..10
  addInfo?: string;
  refDesc?: string;
  sellerIdtku: string; // NPWP(16)+cabang(6) = 22 digit
  buyerTin: string; // NPWP pembeli 16 digit (0000000000000000 utk non-NPWP)
  buyerDocument?: string; // TIN | Passport | Other
  buyerCountry?: string; // kode negara, default IND
  buyerName: string;
  buyerAddress?: string | null;
  buyerEmail?: string | null;
  buyerIdtku: string;
  lines: XmlLine[];
}

/**
 * Bangun XML bulk e-Faktur Pajak Keluaran (PK) untuk import ke Coretax.
 * Struktur & nama elemen mengikuti PERSIS "Sample Faktur PK Template v.1.4"
 * (TaxInvoiceBulk → ListOfTaxInvoice → TaxInvoice → ListOfGoodService).
 */
export function buildCoretaxXml(seller: { tin: string }, invoices: XmlInvoice[]): string {
  const taxInvoices = invoices
    .map((inv) => {
      const goods = inv.lines
        .map(
          (l) => `				<GoodService>
					<Opt>${l.opt ?? "A"}</Opt>
					<Code>${esc(l.code ?? "000000")}</Code>
					<Name>${esc(l.name)}</Name>
					<Unit>${esc(l.unit)}</Unit>
					<Price>${money(l.price)}</Price>
					<Qty>${qtyStr(l.qty)}</Qty>
					<TotalDiscount>${money(l.discount ?? 0)}</TotalDiscount>
					<TaxBase>${money(l.taxBase)}</TaxBase>
					<OtherTaxBase>${money(l.taxBase)}</OtherTaxBase>
					<VATRate>${Math.round(l.vatRate)}</VATRate>
					<VAT>${money(l.vat)}</VAT>
					<STLGRate>0</STLGRate>
					<STLG>0</STLG>
				</GoodService>`,
        )
        .join("\n");

      return `		<TaxInvoice>
			<TaxInvoiceDate>${isoDate(inv.date)}</TaxInvoiceDate>
			<TaxInvoiceOpt>${esc(inv.opt ?? "Normal")}</TaxInvoiceOpt>
			<TrxCode>${esc(inv.trxCode)}</TrxCode>
			<AddInfo>${esc(inv.addInfo)}</AddInfo>
			<CustomDoc></CustomDoc>
			<CustomDocMonthYear></CustomDocMonthYear>
			<RefDesc>${esc(inv.refDesc)}</RefDesc>
			<FacilityStamp></FacilityStamp>
			<SellerIDTKU>${esc(inv.sellerIdtku)}</SellerIDTKU>
			<BuyerTin>${esc(inv.buyerTin)}</BuyerTin>
			<BuyerDocument>${esc(inv.buyerDocument ?? "TIN")}</BuyerDocument>
			<BuyerCountry>${esc(inv.buyerCountry ?? "IND")}</BuyerCountry>
			<BuyerDocumentNumber></BuyerDocumentNumber>
			<BuyerName>${esc(inv.buyerName)}</BuyerName>
			<BuyerAdress>${esc(inv.buyerAddress)}</BuyerAdress>
			<BuyerEmail>${esc(inv.buyerEmail)}</BuyerEmail>
			<BuyerIDTKU>${esc(inv.buyerIdtku)}</BuyerIDTKU>
			<ListOfGoodService>
${goods}
			</ListOfGoodService>
		</TaxInvoice>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="utf-8" ?>
<TaxInvoiceBulk xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="TaxInvoice.xsd">
	<TIN>${esc(seller.tin)}</TIN>
	<ListOfTaxInvoice>
${taxInvoices}
	</ListOfTaxInvoice>
</TaxInvoiceBulk>`;
}

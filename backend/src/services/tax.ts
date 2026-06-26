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

const num = (n: unknown) => Number(n).toFixed(2);
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

interface XmlLine { name: string; unit: string; price: number; qty: number; taxBase: number; vat: number }
interface XmlInvoice {
  nsfp: string;
  date: Date;
  trxCode: string;
  buyerNpwp: string;
  buyerName: string;
  buyerAddress?: string | null;
  dpp: number;
  ppn: number;
  lines: XmlLine[];
}

/**
 * Build a Coretax bulk e-Faktur XML for OUTPUT (faktur keluaran) invoices.
 * Element names follow the DJP Coretax TaxInvoiceBulk schema (representative).
 */
export function buildCoretaxXml(company: { npwp: string; name: string }, invoices: XmlInvoice[]): string {
  const items = invoices
    .map((inv) => {
      const goods = inv.lines
        .map(
          (l) => `        <GoodService>
          <Opt>A</Opt>
          <Code>000000</Code>
          <Name>${esc(l.name)}</Name>
          <Unit>UM.0018</Unit>
          <Price>${num(l.price)}</Price>
          <Qty>${num(l.qty)}</Qty>
          <TotalDiscount>0.00</TotalDiscount>
          <TaxBase>${num(l.taxBase)}</TaxBase>
          <OtherTaxBase>${num((l.taxBase * 11) / 12)}</OtherTaxBase>
          <VATRate>12</VATRate>
          <VAT>${num(l.vat)}</VAT>
          <STLGRate>0</STLGRate>
          <STLG>0.00</STLG>
        </GoodService>`,
        )
        .join("\n");
      return `    <TaxInvoice>
      <TaxInvoiceDate>${isoDate(inv.date)}</TaxInvoiceDate>
      <TaxInvoiceOpt>Normal</TaxInvoiceOpt>
      <TrxCode>${esc(inv.trxCode)}</TrxCode>
      <AddInfo></AddInfo>
      <CustomDoc></CustomDoc>
      <RefDesc>${esc(inv.nsfp)}</RefDesc>
      <FacilityStamp></FacilityStamp>
      <SellerIDTKU>${esc(company.npwp)}000000</SellerIDTKU>
      <BuyerTin>${esc(inv.buyerNpwp)}</BuyerTin>
      <BuyerDocument>TIN</BuyerDocument>
      <BuyerCountry>IDN</BuyerCountry>
      <BuyerDocumentNumber></BuyerDocumentNumber>
      <BuyerName>${esc(inv.buyerName)}</BuyerName>
      <BuyerAdress>${esc(inv.buyerAddress)}</BuyerAdress>
      <BuyerIDTKU>${esc(inv.buyerNpwp)}000000</BuyerIDTKU>
      <ListOfGoodService>
${goods}
      </ListOfGoodService>
    </TaxInvoice>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<TaxInvoiceBulk xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <TIN>${esc(company.npwp)}</TIN>
  <ListOfTaxInvoice>
${items}
  </ListOfTaxInvoice>
</TaxInvoiceBulk>`;
}

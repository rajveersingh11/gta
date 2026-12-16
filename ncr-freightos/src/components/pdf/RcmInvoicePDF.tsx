'use client';

import React from 'react';
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { FirmSettings, TripBundle } from '@/types/freight';
import { amountInIndianWords } from '@/lib/utils/compliance';

const styles = StyleSheet.create({
  page: {
    padding: 28,
    fontSize: 8.5,
    fontFamily: 'Helvetica',
    color: '#1e1b18',
  },
  header: {
    borderWidth: 1.5,
    borderColor: '#24211f',
    padding: 10,
    textAlign: 'center',
    marginBottom: 10,
  },
  firmName: {
    fontSize: 15,
    fontFamily: 'Helvetica-Bold',
  },
  sub: {
    fontSize: 8,
    color: '#444',
    marginTop: 2,
  },
  invBadge: {
    marginTop: 6,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#ccc',
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
  },
  row: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#24211f',
    marginBottom: 8,
  },
  col50: {
    width: '50%',
    padding: 8,
  },
  colBorder: {
    borderRightWidth: 1,
    borderRightColor: '#24211f',
  },
  table: {
    borderWidth: 1,
    borderColor: '#24211f',
    marginBottom: 8,
  },
  tHead: {
    flexDirection: 'row',
    backgroundColor: '#24211f',
    color: '#ffffff',
    padding: 6,
    fontFamily: 'Helvetica-Bold',
  },
  tRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#d6d3d1',
    padding: 6,
  },
  totalsBox: {
    alignSelf: 'flex-end',
    width: '52%',
    borderWidth: 1,
    borderColor: '#24211f',
    padding: 8,
    marginBottom: 8,
  },
  totalLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  declBox: {
    borderWidth: 1,
    borderColor: '#24211f',
    padding: 8,
    marginBottom: 8,
    backgroundColor: '#fafafa',
  },
  bankBox: {
    borderWidth: 1,
    borderColor: '#24211f',
    padding: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});

export interface RcmInvoicePDFProps {
  bundle: TripBundle;
  firm: FirmSettings;
}

export function RcmInvoicePDF({ bundle, firm }: RcmInvoicePDFProps) {
  const { trip, client, vehicle, financials } = bundle;
  const invNo = financials.invoice_no || `INV-${trip.lr_number}`;
  const invDate = financials.invoice_date || trip.trip_date;
  const totalReceived = financials.client_adv_recd + financials.client_bal_recd;
  const netBalance = Math.max(0, financials.total_client_bill - totalReceived);
  const rcmPayerIsConsignee =
    trip.gst_payable_by === 'Consignee' && Boolean(trip.consignee_gstin);
  const rcmPayerName = rcmPayerIsConsignee
    ? trip.consignee_name || client.company_name
    : client.company_name;
  const rcmPayerGstin = rcmPayerIsConsignee
    ? trip.consignee_gstin!
    : client.gstin;
  const rcmStateCode = rcmPayerGstin.slice(0, 2) || client.state_code;

  return (
    <Document title={`RCM_Invoice_${invNo}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.firmName}>{firm.trade_name}</Text>
          <Text style={styles.sub}>Goods Transport Agency & Industrial Logistics</Text>
          <Text style={styles.sub}>{firm.registered_address}</Text>
          <Text style={styles.sub}>
            GSTIN: {firm.gstin} | PAN: {firm.pan} | Udyam: {firm.udyam_no}
          </Text>
          <Text style={styles.sub}>
            Phone: {firm.ops_phone} | Email: {firm.accounts_email}
          </Text>
          <Text style={styles.invBadge}>
            TAX INVOICE (GOODS TRANSPORT AGENCY) — [Tax Payable on Reverse Charge Basis - CGST
            Rule 54(3)]
          </Text>
        </View>

        <View style={styles.row}>
          <View style={[styles.col50, styles.colBorder]}>
            <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 4 }}>
              BILLED TO / CONSIGNOR &amp; RCM PAYER ({trip.gst_payable_by}):
            </Text>
            <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 2 }}>
              {client.company_name}
            </Text>
            <Text style={{ marginBottom: 2 }}>{client.billing_address}</Text>
            <Text style={{ marginBottom: 3 }}>
              Consignor GSTIN: {client.gstin} | State Code: {client.state_code}
            </Text>
            {trip.consignee_name && (
              <Text style={{ fontSize: 7.5 }}>
                Consignee: {trip.consignee_name}
                {trip.consignee_gstin ? ` (GSTIN: ${trip.consignee_gstin})` : ''}
              </Text>
            )}
          </View>
          <View style={styles.col50}>
            <Text style={{ marginBottom: 2 }}>Invoice No.: {invNo}</Text>
            <Text style={{ marginBottom: 2 }}>Invoice Date: {invDate}</Text>
            <Text style={{ marginBottom: 2 }}>Payment Terms: {client.payment_terms}</Text>
            <Text style={{ marginBottom: 2 }}>
              Due Date: {financials.due_date || invDate}
            </Text>
            <Text style={{ marginBottom: 2 }}>
              Place of Supply: State Code {rcmStateCode}
            </Text>
            <Text style={{ marginBottom: 2 }}>
              RCM Liable GSTIN: {rcmPayerGstin} ({trip.gst_payable_by})
            </Text>
            <Text style={{ fontFamily: 'Helvetica-Bold' }}>
              Reverse Charge: YES (5% RCM)
            </Text>
          </View>
        </View>

        <View style={styles.table}>
          <View style={styles.tHead}>
            <Text style={{ width: '6%' }}>SL</Text>
            <Text style={{ width: '20%' }}>LR No. & Date</Text>
            <Text style={{ width: '20%' }}>Vehicle No. & Type</Text>
            <Text style={{ width: '24%' }}>Origin -&gt; Dest</Text>
            <Text style={{ width: '10%', textAlign: 'right' }}>Wt (Kg)</Text>
            <Text style={{ width: '8%', textAlign: 'center' }}>SAC</Text>
            <Text style={{ width: '12%', textAlign: 'right' }}>Amount (INR)</Text>
          </View>
          <View style={styles.tRow}>
            <Text style={{ width: '6%' }}>1</Text>
            <Text style={{ width: '20%' }}>
              {trip.lr_number}
              {'\n'}
              {trip.trip_date}
            </Text>
            <Text style={{ width: '20%' }}>
              {vehicle?.vehicle_number || 'Market Truck'}
              {'\n'}({vehicle?.vehicle_type || 'Closed'})
            </Text>
            <Text style={{ width: '24%' }}>
              {trip.origin_hub} -&gt; {trip.destination_hub}
              {'\n'}Goods: {trip.goods_description || 'General Cargo'}
              {'\n'}Inv: {trip.party_invoice_no || '-'}
            </Text>
            <Text style={{ width: '10%', textAlign: 'right' }}>
              {trip.actual_weight_kg ? `G:${trip.actual_weight_kg}` : '-'}
              {'\n'}
              {trip.charged_weight_kg ? `C:${trip.charged_weight_kg}` : ''}
            </Text>
            <Text style={{ width: '8%', textAlign: 'center' }}>{firm.sac_code}</Text>
            <Text style={{ width: '12%', textAlign: 'right' }}>
              {financials.client_freight.toFixed(2)}
            </Text>
          </View>
          {financials.client_halting > 0 && (
            <View style={styles.tRow}>
              <Text style={{ width: '6%' }}>2</Text>
              <Text style={{ width: '72%' }}>
                Halting / Detention Charges (beyond 24 hrs free period)
              </Text>
              <Text style={{ width: '10%', textAlign: 'center' }}>{firm.sac_code}</Text>
              <Text style={{ width: '12%', textAlign: 'right' }}>
                {financials.client_halting.toFixed(2)}
              </Text>
            </View>
          )}
          {financials.extra_charges > 0 && (
            <View style={styles.tRow}>
              <Text style={{ width: '6%' }}>3</Text>
              <Text style={{ width: '72%' }}>
                Extra Unloading Point / Green Tax / MCD Toll (at actuals)
              </Text>
              <Text style={{ width: '10%', textAlign: 'center' }}>{firm.sac_code}</Text>
              <Text style={{ width: '12%', textAlign: 'right' }}>
                {financials.extra_charges.toFixed(2)}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.totalsBox}>
          <View style={styles.totalLine}>
            <Text>TOTAL TAXABLE VALUE:</Text>
            <Text style={{ fontFamily: 'Helvetica-Bold' }}>
              INR {financials.total_client_bill.toFixed(2)}
            </Text>
          </View>
          <View style={styles.totalLine}>
            <Text>GST (5% RCM Payable by Client):</Text>
            <Text>INR 0.00</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>LESS: ADVANCE / RECEIVED:</Text>
            <Text>INR {totalReceived.toFixed(2)}</Text>
          </View>
          <View
            style={[
              styles.totalLine,
              {
                borderTopWidth: 1,
                borderTopColor: '#24211f',
                paddingTop: 4,
                marginTop: 2,
              },
            ]}
          >
            <Text style={{ fontFamily: 'Helvetica-Bold' }}>NET BALANCE PAYABLE:</Text>
            <Text style={{ fontFamily: 'Helvetica-Bold' }}>
              INR {netBalance.toFixed(2)}
            </Text>
          </View>
        </View>

        <View style={styles.declBox}>
          <Text style={{ marginBottom: 2 }}>
            <Text style={{ fontFamily: 'Helvetica-Bold' }}>Balance Payable in Words: </Text>
            {amountInIndianWords(netBalance)}
          </Text>
          <Text>
            <Text style={{ fontFamily: 'Helvetica-Bold' }}>Total Invoice Value in Words: </Text>
            {amountInIndianWords(financials.total_client_bill)}
          </Text>
        </View>

        <View style={styles.declBox}>
          <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 4 }}>
            MANDATORY STATUTORY DECLARATIONS:
          </Text>
          <Text style={{ fontSize: 7.5, lineHeight: 1.4 }}>
            1. GST RCM NOTE: GST @ 5% is payable directly by the Recipient (M/s{' '}
            {rcmPayerName}, GSTIN: {rcmPayerGstin}, {trip.gst_payable_by}) under Reverse Charge Mechanism (RCM)
            pursuant to Notification No. 13/2017-Central Tax (Rate) & Section 9(3) of CGST Act,
            2017. We have NOT availed any Input Tax Credit (ITC) on inputs/input services used in
            supplying this GTA service.{'\n'}
            2. 0% TDS EXEMPTION NOTE: No TDS is deductible under Section 393(4), Table Sl. No. 8(a)
            of the Income-tax Act, 2025 [erstwhile Section 194C(6)], as we own &lt;= 10 goods
            carriages (PAN: {firm.pan}; signed declaration on record).{'\n'}
            3. HALTING TERMS: 24 hours free at loading/unloading; INR 1,200/day (up to 20ft) or INR
            1,500/day (32ft) chargeable thereafter.
          </Text>
        </View>

        <View style={styles.bankBox}>
          <View>
            <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 3 }}>
              BANK DETAILS FOR NEFT / IMPS / RTGS:
            </Text>
            <Text>A/C Name: {firm.bank_account_name}</Text>
            <Text>Bank: {firm.bank_name_branch}</Text>
            <Text>
              A/C No.: {firm.bank_account_no} | IFSC: {firm.bank_ifsc}
            </Text>
          </View>
          <View style={{ justifyContent: 'flex-end', alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: 'Helvetica-Bold' }}>For {firm.trade_name}</Text>
            <Text style={{ fontSize: 7.5, marginTop: 18 }}>Authorised Signatory</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

'use client';

import React from 'react';
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { FirmSettings, TripBundle } from '@/types/freight';

const styles = StyleSheet.create({
  page: {
    padding: 24,
    fontSize: 8.5,
    fontFamily: 'Helvetica',
    color: '#1e1b18',
  },
  copyBanner: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#24211f',
  },
  headerBox: {
    borderWidth: 1.5,
    borderColor: '#24211f',
    padding: 10,
    marginBottom: 8,
    textAlign: 'center',
  },
  firmName: {
    fontSize: 14,
    fontFamily: 'Helvetica-Bold',
    color: '#24211f',
  },
  subTitle: {
    fontSize: 8,
    marginTop: 2,
    color: '#444',
  },
  titleStrip: {
    marginTop: 6,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#ccc',
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
  },
  gridRow: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#24211f',
    marginBottom: 6,
  },
  colHalf: {
    width: '50%',
    padding: 6,
  },
  colDivider: {
    borderRightWidth: 1,
    borderRightColor: '#24211f',
  },
  sectionHeading: {
    fontSize: 8,
    fontFamily: 'Helvetica-Bold',
    backgroundColor: '#24211f',
    color: '#ffffff',
    paddingVertical: 3,
    paddingHorizontal: 6,
    marginBottom: 4,
  },
  kvRow: {
    flexDirection: 'row',
    marginBottom: 2.5,
  },
  kvLabel: {
    width: 92,
    fontFamily: 'Helvetica-Bold',
    color: '#333',
  },
  kvVal: {
    flex: 1,
  },
  table: {
    borderWidth: 1,
    borderColor: '#24211f',
    marginBottom: 6,
  },
  tableHead: {
    flexDirection: 'row',
    backgroundColor: '#f3f1ef',
    borderBottomWidth: 1,
    borderBottomColor: '#24211f',
    fontFamily: 'Helvetica-Bold',
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  tableBody: {
    flexDirection: 'row',
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  noteBox: {
    borderWidth: 1,
    borderColor: '#24211f',
    padding: 6,
    marginBottom: 6,
    backgroundColor: '#fafafa',
  },
  podBox: {
    borderWidth: 1,
    borderColor: '#24211f',
    padding: 8,
  },
  signRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 22,
  },
  signLine: {
    width: '42%',
    borderTopWidth: 1,
    borderTopColor: '#24211f',
    paddingTop: 3,
    textAlign: 'center',
    fontSize: 8,
  },
});

const COPY_VARIANTS = [
  { label: 'COPY 1: CONSIGNOR COPY (WHITE)', bg: '#ffffff', text: '#24211f' },
  { label: 'COPY 2: CONSIGNEE COPY (PINK)', bg: '#fce7f3', text: '#831843' },
  { label: 'COPY 3: DRIVER / POD COPY (YELLOW)', bg: '#fef9c3', text: '#713f12' },
  { label: 'COPY 4: GTA OFFICE COPY (GREEN)', bg: '#dcfce7', text: '#14532d' },
];

export interface LorryReceiptPDFProps {
  bundle: TripBundle;
  firm: FirmSettings;
  fourCopies?: boolean;
}

export function LorryReceiptPDF({
  bundle,
  firm,
  fourCopies = true,
}: LorryReceiptPDFProps) {
  const { trip, client, vehicle, financials } = bundle;
  const copies = fourCopies ? COPY_VARIANTS : [COPY_VARIANTS[0]];
  const advanceAmount = Math.round(financials.total_client_bill * 0.8);
  const balanceAmount = financials.total_client_bill - advanceAmount;
  const gstRcmGstin =
    trip.gst_payable_by === 'Consignee' && trip.consignee_gstin
      ? trip.consignee_gstin
      : client.gstin;

  return (
    <Document title={`LR_${trip.lr_number}`}>
      {copies.map((copy) => (
        <Page key={copy.label} size="A4" style={styles.page}>
          <View style={[styles.copyBanner, { backgroundColor: copy.bg }]}>
            <Text style={{ fontFamily: 'Helvetica-Bold', color: copy.text }}>
              {copy.label}
            </Text>
            <Text style={{ color: copy.text }}>CGST Rule 54(3) Compliant</Text>
          </View>

          <View style={styles.headerBox}>
            <Text style={styles.firmName}>{firm.trade_name} (GTA & LOGISTICS)</Text>
            <Text style={styles.subTitle}>{firm.registered_address}</Text>
            <Text style={styles.subTitle}>
              GSTIN: {firm.gstin} | PAN: {firm.pan} | Udyam: {firm.udyam_no} | Tel:{' '}
              {firm.ops_phone}
            </Text>
            <Text style={styles.titleStrip}>
              CONSIGNMENT NOTE / LORRY RECEIPT (BILTY) — [Issued under CGST Rule 54(3)]
            </Text>
          </View>

          <View style={styles.gridRow}>
            <View style={[styles.colHalf, styles.colDivider]}>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>LR / GR No.:</Text>
                <Text style={[styles.kvVal, { fontFamily: 'Helvetica-Bold' }]}>
                  {trip.lr_number}
                </Text>
              </View>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>Vehicle No.:</Text>
                <Text style={styles.kvVal}>
                  {vehicle?.vehicle_number || 'Pending'} ({vehicle?.vehicle_type || 'Closed'})
                </Text>
              </View>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>Origin (From):</Text>
                <Text style={styles.kvVal}>{trip.origin_hub}</Text>
              </View>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>Driver Name:</Text>
                <Text style={styles.kvVal}>{trip.driver_name}</Text>
              </View>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>Bolt Seal No.:</Text>
                <Text style={[styles.kvVal, { fontFamily: 'Helvetica-Bold' }]}>
                  {trip.bolt_seal_number || 'PENDING'}
                </Text>
              </View>
            </View>
            <View style={styles.colHalf}>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>LR Date:</Text>
                <Text style={styles.kvVal}>{trip.trip_date}</Text>
              </View>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>Driver Mobile:</Text>
                <Text style={styles.kvVal}>{trip.driver_phone}</Text>
              </View>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>Destination (To):</Text>
                <Text style={styles.kvVal}>{trip.destination_hub}</Text>
              </View>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>Driver DL No.:</Text>
                <Text style={styles.kvVal}>{trip.driver_dl_no || 'On File'}</Text>
              </View>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>E-Way Bill No.:</Text>
                <Text style={styles.kvVal}>{trip.eway_bill_no || 'Part-B Pending'}</Text>
              </View>
            </View>
          </View>

          <View style={styles.gridRow}>
            <View style={[styles.colHalf, styles.colDivider]}>
              <Text style={styles.sectionHeading}>CONSIGNOR (SENDER) DETAILS</Text>
              <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 2 }}>
                {client.company_name}
              </Text>
              <Text style={{ marginBottom: 2 }}>{client.billing_address}</Text>
              <Text>GSTIN: {client.gstin}</Text>
            </View>
            <View style={styles.colHalf}>
              <Text style={styles.sectionHeading}>CONSIGNEE (RECEIVER) DETAILS</Text>
              <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 2 }}>
                {trip.consignee_name || 'As Per Party Invoice'}
              </Text>
              <Text style={{ marginBottom: 2 }}>
                {trip.consignee_address || trip.destination_hub}
              </Text>
              <Text>GSTIN: {trip.consignee_gstin || 'Unregistered / As Per Invoice'}</Text>
            </View>
          </View>

          <View style={styles.table}>
            <View style={styles.tableHead}>
              <Text style={{ width: '14%' }}>No. of Pkgs</Text>
              <Text style={{ width: '50%' }}>Description of Goods (Said to Contain)</Text>
              <Text style={{ width: '18%', textAlign: 'right' }}>Actual Wt (Kg)</Text>
              <Text style={{ width: '18%', textAlign: 'right' }}>Charged Wt (Kg)</Text>
            </View>
            <View style={styles.tableBody}>
              <Text style={{ width: '14%' }}>{trip.no_of_pkgs || '-'}</Text>
              <Text style={{ width: '50%' }}>
                {trip.goods_description || 'Industrial B2B Cargo (Closed Container)'}
              </Text>
              <Text style={{ width: '18%', textAlign: 'right' }}>
                {trip.actual_weight_kg ? `${trip.actual_weight_kg} Kg` : '-'}
              </Text>
              <Text style={{ width: '18%', textAlign: 'right' }}>
                {trip.charged_weight_kg ? `${trip.charged_weight_kg} Kg` : '-'}
              </Text>
            </View>
          </View>

          <View style={styles.noteBox}>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Party Invoice No.:</Text>
              <Text style={styles.kvVal}>
                {trip.party_invoice_no || '-'} (Date: {trip.party_invoice_date || trip.trip_date} |
                Value: INR {Number(trip.party_invoice_value || 0).toLocaleString('en-IN')}/-)
              </Text>
            </View>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Transit Insurance:</Text>
              <Text style={styles.kvVal}>
                [X] AT OWNER&apos;S RISK (Carrier not liable for natural/transit loss unless proven
                negligence; max liability as per Carriage by Road Act, 2007)
              </Text>
            </View>
          </View>

          <View style={styles.noteBox}>
            <Text style={styles.sectionHeading}>
              FREIGHT & GST LIABILITY DETAILS (CGST RULE 54(3))
            </Text>
            <Text style={{ marginBottom: 3 }}>
              Freight Basis: [{trip.freight_basis}] | Total Freight: INR{' '}
              {financials.total_client_bill.toLocaleString('en-IN')}/- | Advance (80%): INR{' '}
              {advanceAmount.toLocaleString('en-IN')}/- | Balance (20%): INR{' '}
              {balanceAmount.toLocaleString('en-IN')}/-
            </Text>
            <Text style={{ marginBottom: 3 }}>
              GST Payable By: {trip.gst_payable_by} (5% RCM) | GSTIN Liable for RCM:{' '}
              {gstRcmGstin}
            </Text>
            <Text style={{ fontSize: 7.5, color: '#444' }}>
              * Services provided under 5% GST Reverse Charge Mechanism (SAC {firm.sac_code}). No
              ITC availed by GTA. 0% TDS exempt u/s 393(4), Table Sl. No. 8(a) [erstwhile 194C(6)]
              of Income-tax Act.
            </Text>
          </View>

          <View style={styles.noteBox}>
            <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 2 }}>
              TERMS & HALTING CONDITIONS
            </Text>
            <Text style={{ fontSize: 7.5, lineHeight: 1.35 }}>
              1. Free Time: 24 hours free for loading and 24 hours free for unloading from vehicle
              reporting time.{'\n'}
              2. Halting / Detention Charges: INR 1,200/day (14ft/17ft/20ft) and INR 1,500/day (32ft
              SXL/MXL) payable extra beyond 24-hour free period.{'\n'}
              3. Container delivered with Bolt Seal intact constitutes full and clean delivery.
              {'\n'}
              4. Disputes subject to Gautam Buddha Nagar (Noida) / Delhi jurisdiction only.
            </Text>
          </View>

          <View style={styles.podBox}>
            <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 4 }}>
              PROOF OF DELIVERY (POD) ACKNOWLEDGMENT BLOCK
            </Text>
            <Text style={{ fontSize: 8, marginBottom: 4 }}>
              Received the above consignment in good order and condition with Bolt Seal Intact:
            </Text>
            <Text style={{ fontSize: 8, marginBottom: 3 }}>
              Vehicle Reported Date & Time: ___________________ | Unloaded Date & Time:
              ___________________
            </Text>
            <Text style={{ fontSize: 8 }}>
              Shortage / Damage (if any): [ NIL / Specify Exact Qty & Reason ]
            </Text>
            <View style={styles.signRow}>
              <Text style={styles.signLine}>Consignee Receiver Signature & Stamp</Text>
              <Text style={styles.signLine}>For {firm.trade_name}</Text>
            </View>
          </View>
        </Page>
      ))}
    </Document>
  );
}

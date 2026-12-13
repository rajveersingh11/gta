'use client';

import React from 'react';
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { Client, FirmSettings } from '@/types/freight';

const styles = StyleSheet.create({
  page: {
    padding: 36,
    fontSize: 10,
    fontFamily: 'Helvetica',
    color: '#1e1b18',
    lineHeight: 1.5,
  },
  letterhead: {
    borderBottomWidth: 2,
    borderBottomColor: '#24211f',
    paddingBottom: 10,
    marginBottom: 16,
    textAlign: 'center',
  },
  firm: {
    fontSize: 16,
    fontFamily: 'Helvetica-Bold',
  },
  titleBox: {
    borderWidth: 1,
    borderColor: '#24211f',
    backgroundColor: '#f5f5f4',
    padding: 10,
    textAlign: 'center',
    marginBottom: 16,
  },
  p: {
    marginBottom: 10,
  },
});

export function TdsDeclarationPDF({
  firm,
  client,
}: {
  firm: FirmSettings;
  client?: Client | null;
}) {
  const today = new Date().toLocaleDateString('en-IN');

  return (
    <Document title={`0_Percent_TDS_Declaration_${firm.pan}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.letterhead}>
          <Text style={styles.firm}>{firm.trade_name}</Text>
          <Text style={{ fontSize: 8.5 }}>{firm.registered_address}</Text>
          <Text style={{ fontSize: 8.5 }}>
            GSTIN: {firm.gstin} | PAN: {firm.pan} | Udyam: {firm.udyam_no} | Tel:{' '}
            {firm.ops_phone}
          </Text>
        </View>

        <View style={styles.titleBox}>
          <Text style={{ fontFamily: 'Helvetica-Bold', fontSize: 11 }}>
            DECLARATION FOR NON-DEDUCTION OF TAX AT SOURCE (0% TDS)
          </Text>
          <Text style={{ fontSize: 9 }}>
            Under Section 393(4), Table Sl. No. 8(a) of the Income-tax Act, 2025
            {'\n'}[Corresponding to Erstwhile Section 194C(6) of the IT Act, 1961]
          </Text>
        </View>

        <Text style={styles.p}>
          Date: {today}
          {'\n'}Financial / Tax Year: 2026-2027
        </Text>

        <Text style={styles.p}>
          To,{'\n'}The Accounts / Finance Department,{'\n'}
          {client?.company_name || '[Client Factory / Company Legal Name]'}
          {'\n'}
          {client?.billing_address || '[Factory Address]'}
          {'\n'}GSTIN: {client?.gstin || '[Client GSTIN]'}
        </Text>

        <Text style={[styles.p, { fontFamily: 'Helvetica-Bold' }]}>
          Subject: Declaration for Nil Deduction of TDS on Freight / Goods Transport Payments
        </Text>

        <Text style={styles.p}>Dear Sir / Madam,</Text>
        <Text style={styles.p}>
          I, {firm.proprietor_name}, Proprietor of {firm.trade_name}, having our registered office
          at {firm.registered_address}, hereby solemnly declare and affirm as follows:
        </Text>
        <Text style={styles.p}>
          1. That {firm.trade_name} is engaged in the business of plying, hiring, and/or leasing of
          goods carriages and operating as a Goods Transport Agency (GTA) issuing valid Consignment
          Notes (Lorry Receipts).
        </Text>
        <Text style={styles.p}>
          2. That I / our firm do NOT own more than ten (10) goods carriages at any time during the
          Tax Year 2026-2027 (Current number of owned goods carriages: ZERO / 0).
        </Text>
        <Text style={styles.p}>
          3. That our Permanent Account Number (PAN) is: {firm.pan} (A self-attested copy of the
          PAN card is enclosed herewith for your records).
        </Text>
        <Text style={styles.p}>
          4. That our GSTIN is: {firm.gstin} (Operating under 5% GST Reverse Charge Mechanism - RCM).
        </Text>
        <Text style={styles.p}>
          5. In view of the above facts and in accordance with Section 393(4), Table Sl. No. 8(a) of
          the Income-tax Act, 2025 [erstwhile Section 194C(6) of the Income-tax Act, 1961], you are
          kindly requested NOT to deduct any Tax at Source (TDS) on freight payments credited or
          paid to {firm.trade_name} during Tax Year 2026-2027.
        </Text>
        <Text style={styles.p}>
          6. I further undertake to immediately intimate your office in writing if the number of
          goods carriages owned by me / our firm exceeds ten (10) at any point during the said Tax
          Year.
        </Text>

        <Text style={{ marginTop: 28 }}>
          Thanking you,{'\n\n'}For {firm.trade_name}
          {'\n'}({firm.proprietor_name} - Proprietor)
        </Text>
      </Page>
    </Document>
  );
}

'use client';

import React from 'react';
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { Client, FirmSettings } from '@/types/freight';
import { ClientInvoiceRow } from '@/lib/billing/clientInvoices';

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
    marginBottom: 10,
  },
  firmName: {
    fontSize: 14,
    fontFamily: 'Helvetica-Bold',
  },
  sub: {
    fontSize: 7.5,
    color: '#444',
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#24211f',
    padding: 8,
    marginBottom: 10,
    backgroundColor: '#f6f4f1',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  summaryCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#d6d3d1',
    padding: 7,
  },
  summaryLabel: {
    fontSize: 6.5,
    color: '#57534e',
    textTransform: 'uppercase',
  },
  summaryValue: {
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    marginTop: 2,
  },
  table: {
    borderWidth: 1,
    borderColor: '#24211f',
  },
  tHead: {
    flexDirection: 'row',
    backgroundColor: '#24211f',
    color: '#ffffff',
    paddingVertical: 5,
    paddingHorizontal: 6,
    fontFamily: 'Helvetica-Bold',
    fontSize: 7,
  },
  tRow: {
    flexDirection: 'row',
    borderTopWidth: 0.75,
    borderTopColor: '#d6d3d1',
    paddingVertical: 5,
    paddingHorizontal: 6,
    fontSize: 7.5,
  },
  colInv: { width: '20%' },
  colLr: { width: '16%' },
  colDate: { width: '12%' },
  colDue: { width: '12%' },
  colNum: { width: '10%', textAlign: 'right' },
  colStatus: { width: '10%', textAlign: 'center' },
  footer: {
    marginTop: 12,
    fontSize: 7,
    color: '#57534e',
  },
});

function formatAmt(value: number): string {
  return `Rs. ${Number(value || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  })}`;
}

export function ClientStatementPDF({
  firm,
  client,
  invoices,
  generatedAt,
  filterLabel,
}: {
  firm: FirmSettings;
  client: Pick<Client, 'company_name' | 'gstin' | 'billing_address'>;
  invoices: ClientInvoiceRow[];
  generatedAt: string;
  filterLabel?: string;
}) {
  const totalBilled = invoices.reduce((sum, r) => sum + r.total, 0);
  const totalReceived = invoices.reduce((sum, r) => sum + r.received, 0);
  const totalOutstanding = invoices.reduce((sum, r) => sum + r.balance, 0);
  const disputedCount = invoices.filter((r) => r.status === 'DISPUTED').length;

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.firmName}>{firm.trade_name}</Text>
          <Text style={styles.sub}>
            {firm.registered_address} | GSTIN: {firm.gstin} | SAC: {firm.sac_code}
          </Text>
          <Text style={styles.sub}>
            Consolidated Client Account Statement (5% GST RCM Applicable — No Supplier Payout Data)
          </Text>
        </View>

        <View style={styles.metaRow}>
          <View>
            <Text style={{ fontFamily: 'Helvetica-Bold', fontSize: 9 }}>
              {client.company_name}
            </Text>
            <Text style={styles.sub}>GSTIN: {client.gstin}</Text>
            <Text style={styles.sub}>{client.billing_address}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: 'Helvetica-Bold', fontSize: 8.5 }}>
              Generated: {generatedAt}
            </Text>
            {filterLabel && <Text style={styles.sub}>Filter: {filterLabel}</Text>}
            <Text style={styles.sub}>Entries: {invoices.length}</Text>
          </View>
        </View>

        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Total Billed</Text>
            <Text style={styles.summaryValue}>{formatAmt(totalBilled)}</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Received</Text>
            <Text style={styles.summaryValue}>{formatAmt(totalReceived)}</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Outstanding</Text>
            <Text style={styles.summaryValue}>{formatAmt(totalOutstanding)}</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Open Disputes</Text>
            <Text style={styles.summaryValue}>{disputedCount}</Text>
          </View>
        </View>

        <View style={styles.table}>
          <View style={styles.tHead}>
            <Text style={styles.colInv}>Invoice No</Text>
            <Text style={styles.colLr}>LR Number</Text>
            <Text style={styles.colDate}>Inv Date</Text>
            <Text style={styles.colDue}>Due Date</Text>
            <Text style={styles.colNum}>Billed</Text>
            <Text style={styles.colNum}>Received</Text>
            <Text style={styles.colNum}>Balance</Text>
            <Text style={styles.colStatus}>Status</Text>
          </View>
          {invoices.map((row) => (
            <View key={row.tripId} style={styles.tRow}>
              <Text style={styles.colInv}>{row.invoiceNumber || 'Not issued'}</Text>
              <Text style={styles.colLr}>{row.lrNumber}</Text>
              <Text style={styles.colDate}>{row.invoiceDate || '-'}</Text>
              <Text style={styles.colDue}>{row.dueDate || '-'}</Text>
              <Text style={styles.colNum}>{row.total.toFixed(0)}</Text>
              <Text style={styles.colNum}>{row.received.toFixed(0)}</Text>
              <Text style={styles.colNum}>{row.balance.toFixed(0)}</Text>
              <Text style={styles.colStatus}>{row.status}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.footer}>
          Computer-generated account statement reflecting reconciled client-side ledger entries only. Individual RCM tax invoices are available in the Compliance Vault. For billing discrepancies, raise a dispute directly from the Invoices portal or contact {firm.accounts_email}.
        </Text>
      </Page>
    </Document>
  );
}

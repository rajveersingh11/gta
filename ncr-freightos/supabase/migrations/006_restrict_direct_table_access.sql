-- The application authenticates through its own signed session cookie and uses
-- server-side authorization with the service-role client; browser clients do
-- not receive direct access to private operational tables.
REVOKE ALL ON TABLE
  firm_settings,
  clients,
  vehicles,
  trips,
  financials,
  payment_events,
  portal_users,
  drivers,
  halting_claims,
  quote_leads,
  auth_sessions,
  auth_audit_events,
  auth_rate_limits,
  operational_audit_events,
  trip_notifications,
  notification_preferences
FROM anon, authenticated;

ALTER TABLE firm_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE financials ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE halting_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE quote_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE operational_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;

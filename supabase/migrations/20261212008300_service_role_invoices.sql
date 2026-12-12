-- Ticket 83 : les Edge Functions (PDF signé, email, notifications
-- d'approbation) lisent et mettent à jour les factures avec la clé
-- service_role. Sans ce GRANT, PostgREST répond 42501 et les fonctions
-- échouent en 500. Le GRANT est idempotent.
grant select, update on public.invoices to service_role;

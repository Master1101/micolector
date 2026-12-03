-- Alertas de precio por correo: cuándo se mandó el aviso (null = falta mandarlo).
alter table price_alerts add column if not exists emailed_at timestamptz;
-- Las que ya se cumplieron antes de tener correo no se avisan de golpe.
update price_alerts set emailed_at = now() where triggered_at is not null and emailed_at is null;

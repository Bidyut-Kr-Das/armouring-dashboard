-- Logistics role (Puja 16-Dec-26): logistics staff, who change the Logistics desk and the deliveries (Rate chart). Additive.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'logistics';

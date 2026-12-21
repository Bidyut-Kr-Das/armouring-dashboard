-- HR role (user, 21-Dec-26): HR staff, who open and change HR > Recruitment and nothing else. Additive.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'hr';

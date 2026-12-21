-- HR > Recruitment (user, 21-Dec-26): the call status's own words apart from the status, work experience as years and months,
-- and an optional start / end of that experience.
ALTER TABLE "hr_candidate" ADD COLUMN "call_remark" TEXT;
ALTER TABLE "hr_candidate" ADD COLUMN "work_experience_months" INTEGER;
ALTER TABLE "hr_candidate" ADD COLUMN "experience_from" DATE;
ALTER TABLE "hr_candidate" ADD COLUMN "experience_to" DATE;
ALTER TABLE "hr_candidate" ADD CONSTRAINT "hr_candidate_work_experience_months_check" CHECK ("work_experience_months" BETWEEN 0 AND 720);

-- Distribution Projects: the first rule set, DP codes (guide section 5, MD mail 14-Dec-26), as the guide words them.
-- All "proposed": the MD approves each on /dist/rules, and only an approved rule raises flags. "condition":
--   days      the rule's threshold in days; null = to confirm (the rule does not run until the MD gives it). proposedDays = the guide's proposal.
--   enforced  the rule is a check made when writing or showing, not a flag.
--   needs     what the rule cannot run without (data the model does not carry, or a rule that is to confirm).
-- Add-only and safe to run twice: a code already in the table is left as it is.
INSERT INTO "dist_rule" ("code", "topic", "rule", "condition", "on_fail", "given_on")
SELECT v.code, v.topic, v.rule, v.condition::jsonb, v.on_fail, DATE '2026-12-14'
FROM (VALUES
  ('DP-A-01', 'Bill follow-up', 'Every open bill has an owner', '{}', 'flag to HOD'),
  ('DP-A-02', 'Bill follow-up', 'A bill in "Followup Yet To Do" for more than to confirm days', '{"days": null}', 'flag to owner, then HOD, then MD'),
  ('DP-A-03', 'Bill follow-up', 'A bill with no stage change for more than to confirm days', '{"days": null}', 'flag to owner'),
  ('DP-A-04', 'Bill follow-up', 'Bill older than to confirm (proposed 365) days', '{"days": null, "proposedDays": 365}', 'flag to MD list'),
  ('DP-A-05', 'Bill follow-up', 'Party bill no is blank or "NOT MENTIONED"', '{}', 'flag to owner'),
  ('DP-A-06', 'Bill follow-up', 'Stage moves only forward, one step at a time, unless MD', '{"enforced": "when a stage is moved"}', 'deny write'),
  ('DP-A-07', 'Bill follow-up', 'Moving a stage needs a follow-up log entry', '{"enforced": "when a stage is moved"}', 'deny write'),
  ('DP-B-01', 'Contractor payment', 'Contractor billed qty > ERP consumed qty (any item)', '{"note": "hold payment: to confirm"}', 'flag + hold payment (to confirm); ask MD'),
  ('DP-B-02', 'Contractor payment', 'Contractor paid > billed', '{}', 'flag; fund requirement for him shows 0'),
  ('DP-C-01', 'Retention and PV', 'Retention claimable and not claimed', '{"note": "claimable = the claimable-from date the source gives; the claimable rule itself is to confirm"}', 'flag to owner'),
  ('DP-C-02', 'Retention and PV', 'PV due (metal price moved) and PV DN/CN not raised', '{"needs": "the PV rule (to confirm) and the metal price and PV sale base, which the data model does not carry"}', 'flag to owner (rule to confirm)'),
  ('DP-D-01', 'Site and material', 'Cost booked, sale not booked (value-add −100%)', '{"needs": "the cost booked per project: the data model has no table for it"}', 'flag: push RA billing'),
  ('DP-D-02', 'Site and material', 'JMR done, survey not done', '{}', 'flag to HOD'),
  ('DP-D-03', 'Site and material', 'Location without HOD / supervisor', '{}', 'flag to project head'),
  ('DP-D-04', 'Site and material', 'Issue value > survey BOQ value', '{"needs": "the survey BOQ value: to confirm that the BOQ in the extract is the survey BOQ and carries its rates"}', 'flag to HOD + audit'),
  ('DP-D-05', 'Site and material', 'Project daily consumption zero for 3 days (to confirm)', '{"days": null, "proposedDays": 3}', 'flag to HOD'),
  ('DP-E-01', 'Data check', 'Any total negative or a % outside a sane range', '{"enforced": "when a figure is shown"}', 'do not show the number; show "data check" and log')
) AS v(code, topic, rule, condition, on_fail)
WHERE NOT EXISTS (SELECT 1 FROM "dist_rule" r WHERE r."code" = v.code);

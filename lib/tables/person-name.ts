// The person's name inside a contact as saved in WhatsApp ("DOM - Sreenivasulu ncc project incharge", "INT-UAE - A Kumar - Alpha & Sons"),
// as SQL: no group (DOM, DEPTT…), no party name, no job or place (user, 17-Dec-26). NULL when no person is named.
// shortcut: the name is what is left after the party's words and the list below; a job or place not listed stays in it. Add the word here, or keep a
// name column in the contact sheet when the list is no longer enough.
const NOT_NAMES = `dom doms deptt dept int gmd gem abn mr mrs ms da epc ltd pvt limited private llp opc india and of the for company corporation group agency agencies agent
  lnt lt larsen toubro tbea dvvnl nbpdcl wbsedcl kseb ksebl pgcil msedcl getco mpjnm jseb tpsodl rvnl pdcl sbpdcl kpil meil bhel ircon nhai rdso jv sail polycab lumino
  purchase purchases purchasedepartment managerpurchase procurement procure manager mgr asst assistant associate senior sr jr dy deputy head hod director dir chief cpo cfo ceo coo md gm agm dgm cgm avp vp svp president ed osd cmd ae je sdo sse ce owner executive officer engineer engg eng engineering coordinator coordination incharge person key dealer consignee contractor contract contracts sales marketing proprietor
  department division div site store stores project projects proj tender tenders tendering supply chain management scm mmd mm finance fin accounts technical mechanical mech electromechanical electro electrical electricals elec ele materials material civil water rural urban irrigation valve valves railway railways rly power distribution commercial office cluster hq ho desk cable cables signalling new old execution planning quality inspection factory evaluation approval vendor list location flexible complaint delivery order finalisation section sbu iwsbu wssbu wwbu bg bd ac acs cond system solution solutions security industrial infra infrastructure infrastructures infratech infraspace construction constructions constr const enterprise enterprises service services technologies developers oil gas export spec gl tl di dms cs
  noida delhi gurgaon gurgao mumbai pune nagpur nasik nashik kolkata kolkotta durgapur hyderabad hyd chennai bangalore banglore bengaluru telangana ranchi doranda patna bihar jharkhand jaipur ajmer kota ahmedabad vadodara lucknow kanpur jhansi prayagraj mainpuri jabalpur bilaspur raipur punjab haryana rajasthan gujarat orissa odisha cuttack bhubaneswar bhubaneshwar balasore puri koraput malkangiri athamalik dholpur guwahati jorhat shillong itanagar arunachal manipur mizoram rangia assam mp up ap ner tirupati tirupti worli dubai uae africa south north east west kenya nepal bhutan afghan saarc faridabad vadod khammam
  acpl kcpl hld dsp rmd vtl bpcl umpesl tpcodl tpnodl ddl mmj rdss jmc oadr exim ent mes hr motor proc samudhra sector township electronics hitech bijlee general issue srexecutive srmanager asstmanager srgm cc dm is exp limi viral videos`
  .split(/\s+/);

/** `contact` and `party` are SQL text columns. Parts are cut at a dash with a space; the first part that names a person wins, so the closing party part never does; a later part of one
 *  all-capitals word is the sheet's code for the party ("AKIAIPAI"). */
export const personName = (contact: string, party: string) => `(SELECT s.name FROM (
    SELECT part.n, initcap(string_agg(w.word, ' ' ORDER BY w.i)) AS name, max(length(w.key)) AS longest, part.txt ~ '^[A-Z]+$' AS code
    FROM regexp_split_to_table(regexp_replace(regexp_replace(${contact}, '\\([^)]*\\)?|\\[[^\\]]*\\]?|\\m[A-Za-z]{1,3}[0-9]+\\M', ' ', 'g'), '^\\s*(int-[^-]*-|t\\s)', '', 'i'), '\\s+-+\\s*|-\\s+') WITH ORDINALITY part(txt, n),
      LATERAL (SELECT word, i, regexp_replace(lower(word), '[^a-z]', '', 'g') AS key
        FROM regexp_split_to_table(split_part(part.txt, '-', 1), '[^A-Za-z.'']+') WITH ORDINALITY x(word, i)) w,
      LATERAL (SELECT regexp_replace(lower(${party}), '[^a-z]', '', 'g') AS joined, regexp_split_to_array(lower(${party}), '[^a-z]+') AS words) p
    WHERE w.key <> '' AND w.key <> ALL ('{${[...new Set(NOT_NAMES)].join(",")}}') AND w.key <> ALL (p.words)
      AND NOT (length(w.key) >= 4 AND position(w.key IN p.joined) > 0) AND NOT (length(w.key) >= 2 AND p.joined LIKE w.key || '%')
      AND NOT EXISTS (SELECT 1 FROM unnest(p.words) pw WHERE length(pw) >= 5 AND w.key LIKE pw || '%')
    GROUP BY part.n, part.txt) s
  WHERE s.longest >= 3 AND NOT (s.n > 2 AND s.code)
  ORDER BY s.n LIMIT 1)`;

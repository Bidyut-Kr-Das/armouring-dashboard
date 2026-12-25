// The docket sync's mail documents (lib/gtp/real-sheet.ts). Made-up rows only.
import { describe, expect, it } from "vitest";
import { mailGtpsOf } from "../../lib/gtp/real-sheet.ts";

describe("gtp docket sync (the daily job's step)", () => {
  it("mail documents: Laser GTP rows with one docket, from the column, the thread or the subject", () => {
    const link = (n: number) => `https://drive.google.com/file/d/${String(n).repeat(25)}/view?usp=drivesdk`, mail = (t: string) => `https://mail.google.com/mail/u/0/#all/${t}`;
    const row = (company: string, type: string, status: string, file: string, subject: string, docket: string, n: number, t: string) => ["46375.4", company, type, status, file, "Client", subject, docket, "", "App", link(n), "", mail(t)];
    const tab = [["Asmita Mallick – documents mapped to you"], ["Mail date", "Company", "Type", "Status", "File name", "Client", "Mail subject", "Docket no.", "PO no.", "App", "Drive link", "Duplicate check", "Mail link"],
      row("Laser", "GTP", "Approved", "GTP A.pdf", "Re: approval", "ENQ 00001", 1, "t1"),
      row("Laser", "GTP", "Unapproved", "GTP A.pdf", "Fwd: approval", "", 1, "t9"), // the same file again
      row("Laser", "GTP", "Unapproved", "GTP B.pdf", "Re: offer", "", 2, "t2"), // by its thread
      row("Laser", "GTP", "Draft", "GTP C.pdf", "DOCUMENTS AGAINST PO DOCKET ID 00003", "", 3, "t3"),
      row("Laser", "GTP", "Unapproved", "GTP-00001 D.pdf", "Re: offer", "", 4, "t4"), // a bare GTP number is not a docket
      row("Laser", "GTP", "Unapproved", "GTP E.pdf", "ENQ-00001 and ENQ-00002", "", 5, "t5"), // two dockets
      row("Laser", "Drawing", "Approved", "DRG.pdf", "ENQ-00001", "ENQ 00001", 6, "t6"),
      row("GMD", "GTP", "Approved", "GTP F.pdf", "ENQ-00001", "ENQ 00001", 7, "t7")];
    expect(mailGtpsOf(tab, new Map([["t2", "ENQ-00002"]]))).toEqual([
      { docket: "00001", driveId: "1".repeat(25), name: "Approved - GTP A.pdf" },
      { docket: "00002", driveId: "2".repeat(25), name: "Unapproved - GTP B.pdf" },
      { docket: "00003", driveId: "3".repeat(25), name: "Draft - GTP C.pdf" },
    ]);
    expect(() => mailGtpsOf([["x"]], new Map())).toThrow(/File name/);
  });
});

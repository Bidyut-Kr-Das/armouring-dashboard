import type { Metadata } from "next";
import { TransporterApp } from "./_app";

export const metadata: Metadata = { manifest: null /* the app is for our own staff */, title: { absolute: "Laser Group Freight Auction" }, description: "Give your rate for Laser Group truck loads.", robots: { index: false } };

/** The transporters' own page, outside the dashboard's sign-in (lib/access/pages.ts OPEN): their mobile number and a one-time code. */
export default function TransporterPage() {
  return <TransporterApp />;
}

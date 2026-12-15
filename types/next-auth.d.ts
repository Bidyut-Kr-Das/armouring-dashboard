import type { DefaultSession } from "next-auth";
import type { Grants } from "@/lib/access/pages";

declare module "next-auth" {
  interface User {
    role?: string;
  }
  interface Session {
    user: { id: string; role: string; factoryRights: string[] | null; pages: Grants } & DefaultSession["user"];
  }
}

// next-auth/jwt only re-exports this; augment the source module.
declare module "@auth/core/jwt" {
  interface JWT {
    role?: string;
    factoryRights?: string[] | null;
    pages?: Grants;
  }
}

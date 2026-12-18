import type { DefaultSession } from "next-auth";
import type { Grants } from "@/lib/access/pages";

declare module "next-auth" {
  interface User {
    role?: string;
  }
  interface Session {
    user: { id: string; role: string; factoryRights: string[] | null; pages: Grants; /** The name in "Allocated To" of a person kept to his own dockets (lib/access/own-dockets.ts), else null. */ own: string | null } & DefaultSession["user"];
  }
}

// next-auth/jwt only re-exports this; augment the source module.
declare module "@auth/core/jwt" {
  interface JWT {
    role?: string;
    factoryRights?: string[] | null;
    pages?: Grants;
    own?: string | null;
  }
}

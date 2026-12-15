"use client";

import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { buttonClass } from "@/components/ui/button";
import { roleDef } from "@/lib/access/roles";
import { RIGHTS, rightsOf } from "@/lib/factory/rights";
import { dateTime } from "@/lib/format";
import type { Row } from "@/lib/tables/shared";

const input = "h-8 rounded-control border border-line bg-surface px-2 text-label";
type Act = (f: FormData) => Promise<void>;

/** Users with their role (changed by a developer on /dev/access) and Factory rights, changed from the row. Admin only (page and table). */
export function UsersTable({ props, setFactoryRights }: { props: ServerDataTableProps; setFactoryRights: Act }) {
  return (
    <ServerDataTable
      {...props}
      cells={{
        lastLoginAt: (r) => (r.lastLoginAt ? dateTime(new Date(String(r.lastLoginAt))) : "never"),
        role: (r) => roleDef(String(r.role)).label,
        factoryCustom: (r) => <FactoryRightsForm key={`${r.id}:${r.role}:${r.factoryCustom}:${r.factoryRights}`} user={r} action={setFactoryRights} />,
      }}
    />
  );
}

function FactoryRightsForm({ user, action }: { user: Row; action: Act }) {
  const custom = user.factoryCustom === true;
  const has = rightsOf({ role: String(user.role), factoryRights: custom ? String(user.factoryRights ?? "").split(",").filter(Boolean) : null });
  return (
    <form action={action} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="id" value={String(user.id)} />
      <button className={buttonClass()}>Save</button>
      <select name="mode" defaultValue={custom ? "custom" : "role"} aria-label={`Factory rights of ${user.email}`} className={input}>
        <option value="role">Same as role</option>
        <option value="custom">Own list</option>
      </select>
      {RIGHTS.map((r) => (
        <label key={r.key} title={r.hint} className="flex items-center gap-1 whitespace-nowrap">
          <input type="checkbox" name="right" value={r.key} defaultChecked={has.includes(r.key)} />
          {r.label}
        </label>
      ))}
    </form>
  );
}

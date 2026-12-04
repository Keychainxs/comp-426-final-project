import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createJiti } from "jiti";
import postgres from "postgres";

// Opt in with a disposable PostgreSQL database. Fixtures live in a unique schema.
const testDatabaseUrl = process.env.HOUSEHOLD_TEST_DATABASE_URL;

test(
  "PostgreSQL serializes household role changes and removals",
  {
    skip:
      !testDatabaseUrl && "Set HOUSEHOLD_TEST_DATABASE_URL for live validation",
    timeout: 30_000,
  },
  async (t) => {
    const schema = `role_test_${randomUUID().replaceAll("-", "")}`;
    const url = new URL(testDatabaseUrl);
    url.searchParams.set("search_path", schema);
    url.searchParams.set("application_name", schema);
    url.searchParams.set("statement_timeout", "10000");
    url.searchParams.set("connect_timeout", "5");
    const fixtureUrl = new URL(url);
    fixtureUrl.searchParams.set("application_name", `${schema}_fixture`);
    const fixture = postgres(fixtureUrl.href, {
      max: 2,
      onnotice: () => {},
    });
    const previousDatabaseUrl = process.env.DATABASE_URL;
    let appClient;
    let schemaCreated = false;

    try {
      await fixture`create schema ${fixture(schema)}`;
      schemaCreated = true;
      await fixture`create type member_role as enum ('admin', 'member')`;
      await fixture`
        create table households (id integer primary key);
      `;
      await fixture`
        create table household_members (
          household_id integer not null references households(id),
          user_id text not null,
          role member_role not null,
          primary key (household_id, user_id)
        )
      `;
      await fixture`insert into households values (42), (99)`;
      // A departure checks open assignments and removes the member from rotations.
      await fixture`create table chores (
        id integer primary key, household_id integer, rotation_order text[], last_assigned_to text
      )`;
      await fixture`create table chore_assignments (
        id integer primary key, chore_id integer, assigned_to text, completed boolean
      )`;
      await fixture`insert into household_members values (99, 'alex', 'admin')`;

      process.env.DATABASE_URL = url.href;
      const load = createJiti(import.meta.url, { tsconfigPaths: true });
      appClient = load("../server/db/index.ts").client;
      const {
        changeHouseholdMemberRole,
        removeHouseholdMember,
        leaveHousehold,
      } = load("../server/db/households.ts");

      async function seedRoster() {
        await fixture`delete from household_members where household_id = 42`;
        await fixture`
          insert into household_members values
            (42, 'alex', 'admin'), (42, 'bailey', 'admin'), (42, 'casey', 'member')
        `;
      }

      async function adminCount() {
        const [row] = await fixture`
          select count(*)::integer as count from household_members
          where household_id = 42 and role = 'admin'
        `;
        return row.count;
      }

      async function runContended(first, second) {
        const pending = [];
        try {
          await fixture.begin(async (tx) => {
            // Hold the household row until both production transactions are
            // waiting on PostgreSQL locks, then let the database serialize them.
            await tx`select id from households where id = 42 for no key update`;
            pending.push(first(), second());
            for (const request of pending) request.catch(() => {});
            for (let attempt = 0; attempt < 100; attempt++) {
              const [row] = await fixture`
                select count(*)::integer as count from pg_stat_activity
                where application_name = ${schema}
                  and datname = current_database()
                  and wait_event_type = 'Lock'
                  and query ilike '%for no key update%'
              `;
              if (row.count === 2) return;
              await delay(25);
            }
            assert.fail(
              "Both production transactions must wait on the household row",
            );
          });
          return await Promise.all(pending);
        } finally {
          await Promise.allSettled(pending);
        }
      }

      await t.test(
        "promotions grant access and demotions revoke it on the next request",
        async () => {
          await seedRoster();
          assert.equal(
            await changeHouseholdMemberRole("casey", 42, "alex", "member"),
            "forbidden",
          );
          assert.equal(
            await changeHouseholdMemberRole("alex", 42, "casey", "admin"),
            "updated",
          );
          assert.equal(
            await changeHouseholdMemberRole("casey", 42, "alex", "member"),
            "updated",
          );
          assert.equal(
            await removeHouseholdMember("alex", 42, "casey"),
            "forbidden",
          );
          assert.equal(
            await changeHouseholdMemberRole("casey", 42, "missing", "admin"),
            "not-member",
          );
          const [otherMembership] = await fixture`
          select role from household_members where household_id = 99 and user_id = 'alex'
        `;
          assert.equal(otherMembership.role, "admin");
        },
      );

      await t.test("concurrent demotions preserve one admin", async () => {
        await seedRoster();
        const results = await runContended(
          () => changeHouseholdMemberRole("alex", 42, "bailey", "member"),
          () => changeHouseholdMemberRole("bailey", 42, "alex", "member"),
        );
        assert.deepEqual(results.sort(), ["forbidden", "updated"]);
        assert.equal(await adminCount(), 1);
      });

      await t.test(
        "concurrent demotion and removal preserve one admin",
        async () => {
          await seedRoster();
          const results = await runContended(
            () => changeHouseholdMemberRole("alex", 42, "bailey", "member"),
            () => removeHouseholdMember("bailey", 42, "alex"),
          );
          assert.ok(results.includes("forbidden"));
          assert.equal(
            results.filter(
              (result) => result === "updated" || result === "removed",
            ).length,
            1,
          );
          assert.equal(await adminCount(), 1);
        },
      );

      await t.test(
        "concurrent self-demotion and departure preserve one admin",
        async () => {
          await seedRoster();
          const results = await runContended(
            () => changeHouseholdMemberRole("alex", 42, "alex", "member"),
            () => leaveHousehold("bailey", 42),
          );
          assert.ok(results.includes("last-admin"));
          assert.equal(await adminCount(), 1);
          const [admin] = await fixture`
          select user_id from household_members where household_id = 42 and role = 'admin'
        `;
          assert.equal(
            await changeHouseholdMemberRole(
              admin.user_id,
              42,
              admin.user_id,
              "member",
            ),
            "last-admin",
          );
        },
      );
    } finally {
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseUrl;
      try {
        await appClient?.end({ timeout: 1 });
        if (schemaCreated)
          await fixture`drop schema ${fixture(schema)} cascade`;
      } finally {
        await fixture.end({ timeout: 1 });
      }
    }
  },
);

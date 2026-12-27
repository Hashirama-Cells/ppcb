#!/usr/bin/env node
// Make a demo for a new business in one command. It becomes a live client when you set "demo": false:
//   npm run new-client -- --name "Peak Roofing" --niche roofing --phone "(555) 010-3300" --city Boulder --timezone America/Denver
import { parseArgs } from "node:util";
import path from "node:path";
import { createClientConfig, listNiches } from "../src/clients.js";
import { publicUrl } from "../src/config.js";

const { values } = parseArgs({
  options: {
    name: { type: "string" },
    niche: { type: "string" },
    phone: { type: "string" },
    city: { type: "string" },
    timezone: { type: "string" },
    "agent-name": { type: "string" },
    slug: { type: "string" },
    force: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (values.help || !values.name) {
  console.log(`Create a business for Oakwhistle.

  npm run new-client -- --name "Peak Roofing" --niche roofing --phone "(555) 010-3300" --city Boulder --timezone America/Denver

  --name        Business name (required)
  --niche       ${listNiches().join(" | ")} (required)
  --phone       Their main phone number (required)
  --city        Main city they serve (required; add more in the file)
  --timezone    e.g. America/New_York, America/Chicago, America/Denver, America/Los_Angeles
  --agent-name  Name the assistant uses (default Riley)
  --slug        Short name for the URL (default: made from --name)
  --force       Replace an existing file`);
  process.exit(values.help ? 0 : 1);
}

try {
  const { id, file } = createClientConfig({
    name: values.name, niche: values.niche, phone: values.phone, city: values.city,
    timezone: values.timezone, agentName: values["agent-name"], slug: values.slug, force: values.force,
  });
  const base = publicUrl() || `http://localhost:${process.env.PORT || 3000}`;
  console.log(`Created ${path.relative(process.cwd(), file)}

Next:
  1. Open that file and check the services, prices, hours and service area against their website.
     Fill in "answers" with sentences the owner approves (warranty, financing and so on). Leave one as ""
     and the assistant passes that question on. It only says what's in this file.
  2. Restart Oakwhistle (or redeploy) so it loads the new business.
  3. Demo link:      ${base}/demo.html?b=${id}
     Dashboard link: ${base}/dashboard.html?b=${id}
     The demo answers on the page and never texts anyone. For a paying client, see docs/go-live.md:
     a live business has its own customer page (/r/${id}), and works without texting.`);
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}

KALIGA V3 compatibility probe — not a production release.
Extract into a separate folder (not the main Kaliga project).
In CMD in the extracted folder run:
  npm install
  npm run probe
Use the existing logged-in Cloudflare account (saj-exp1).
The script creates a randomly named temporary Worker, tests fixed dummy
passwords and an 8 MiB dummy KV value under a unique key with 10-minute TTL,
then leaves the temporary Worker for CPU metrics inspection. It never binds D1 and does not
modify kaliga-v3 or upload real accounts. It uses the existing KALIGA_FILES
namespace. After reviewing results, delete only the kaliga-compat-<random> Worker
from the dashboard; never delete the KALIGA_FILES namespace or kaliga-v3.
Copy the final KALIGA PROBE RESULT JSON. Do not share real passwords or hashes.
A passing HTTP probe is not a guarantee of CPU headroom or production readiness.

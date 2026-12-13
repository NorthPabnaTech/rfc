/**
 * One-off full catalog push to Aialap (AI chat). Products are also synced
 * automatically on every save / delete / stock adjustment; run this once
 * after connecting, or after bulk changes (supplier sync, orders).
 *
 *   npm run sync:aialap -- https://your-domain.com
 *
 * The URL (optional when NEXT_PUBLIC_SITE_URL is the live domain) is used
 * for the product links the bot sends to customers.
 */
import mongoose from 'mongoose';

import { syncAllProductsToAialap } from '@/services/aialap';

async function main() {
  const sent = await syncAllProductsToAialap(process.argv[2]);
  console.log(`Aialap: synced ${sent} product(s).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

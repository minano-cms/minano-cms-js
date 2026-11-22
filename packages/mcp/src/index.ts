import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createAdminClient } from '@minano-cms/sdk/admin';
import { createServer } from './server.js';

const apiKey = process.env.MINANO_CMS_API_KEY;
if (!apiKey) {
  console.error(
    'MINANO_CMS_API_KEY が設定されていません。管理画面の「APIキー」で発行したシークレットキー(sk_...)を環境変数に入れてください。',
  );
  process.exit(1);
}

const client = createAdminClient({
  apiKey,
  ...(process.env.MINANO_CMS_API_URL ? { baseUrl: process.env.MINANO_CMS_API_URL } : {}),
});
await createServer(client).connect(new StdioServerTransport());

import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');

async function ensureBuilt() {
  if (!fs.existsSync(indexHtmlPath)) {
    console.log('dist/index.html não encontrado. Gerando build de produção via Vite...');
    const { build } = await import('vite');
    await build({ root: __dirname });
  }
}

await ensureBuilt();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.static(distDir));

app.use((_req, res) => {
  res.sendFile(indexHtmlPath);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Controle de Refugo - Correios ativo na porta ${PORT}`);
});

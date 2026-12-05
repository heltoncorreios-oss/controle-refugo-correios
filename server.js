import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.static(distDir));

app.use((_req, res) => {
  if (!fs.existsSync(indexHtmlPath)) {
    res
      .status(503)
      .send('Build não encontrado (dist/index.html). Execute "npm run build" antes de iniciar.');
    return;
  }
  res.sendFile(indexHtmlPath);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Controle de Refugo - Correios ativo na porta ${PORT}`);
});

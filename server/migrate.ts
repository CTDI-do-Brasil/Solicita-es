import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, testConnection } from './db';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runAutoMigrations() {
  const isConnected = await testConnection();
  if (!isConnected) {
    console.log('[PostgreSQL] Conexão com o banco não disponível no momento. O servidor responderá, mas certifique-se de configurar as credenciais.');
    return;
  }

  try {
    let sqlPath = path.resolve(__dirname, '../database/init_nexus.sql');
    if (!fs.existsSync(sqlPath)) {
      sqlPath = path.resolve(__dirname, '../database/init_smartbuy.sql');
    }
    if (!fs.existsSync(sqlPath)) {
      console.warn('[PostgreSQL] Arquivo SQL não encontrado em:', sqlPath);
      return;
    }

    const sql = fs.readFileSync(sqlPath, 'utf-8');
    const dbName = process.env.PGDATABASE || 'nexus';
    console.log(`[PostgreSQL] Executando script DDL / Seed em ${dbName}...`);
    await pool.query(sql);

    // Garantir criação e integridade da tabela de configurações SMTP (UOL Host)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS smtp_settings (
        id VARCHAR(50) PRIMARY KEY DEFAULT 'default',
        enabled BOOLEAN NOT NULL DEFAULT true,
        host VARCHAR(255) NOT NULL DEFAULT 'smtps.uhserver.com',
        port INT NOT NULL DEFAULT 465,
        secure BOOLEAN NOT NULL DEFAULT true,
        user_account VARCHAR(255) NOT NULL DEFAULT 'nexus@ctdisystem.com.br',
        pass_account VARCHAR(255) NOT NULL DEFAULT '',
        from_name VARCHAR(255) NOT NULL DEFAULT 'Nexus CTDI <nexus@ctdisystem.com.br>',
        test_recipient VARCHAR(255) NOT NULL DEFAULT 'apongeluppi@ctdi.com',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE smtp_settings ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE smtp_settings ADD COLUMN IF NOT EXISTS host VARCHAR(255) NOT NULL DEFAULT 'smtps.uhserver.com';
      ALTER TABLE smtp_settings ADD COLUMN IF NOT EXISTS port INT NOT NULL DEFAULT 465;
      ALTER TABLE smtp_settings ADD COLUMN IF NOT EXISTS secure BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE smtp_settings ADD COLUMN IF NOT EXISTS user_account VARCHAR(255) NOT NULL DEFAULT 'nexus@ctdisystem.com.br';
      ALTER TABLE smtp_settings ADD COLUMN IF NOT EXISTS pass_account VARCHAR(255) NOT NULL DEFAULT '';
      ALTER TABLE smtp_settings ADD COLUMN IF NOT EXISTS from_name VARCHAR(255) NOT NULL DEFAULT 'Nexus CTDI <nexus@ctdisystem.com.br>';
      ALTER TABLE smtp_settings ADD COLUMN IF NOT EXISTS test_recipient VARCHAR(255) NOT NULL DEFAULT 'apongeluppi@ctdi.com';
      ALTER TABLE smtp_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

      -- Desacopla constraint estrita de chave estrangeira para permitir que requisições salvem mesmo se o usuário ainda não tiver sido sincronizado
      ALTER TABLE purchase_requests DROP CONSTRAINT IF EXISTS purchase_requests_requester_id_fkey;
      ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS payment_method VARCHAR(255);
      ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS invoices JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS delivery_receipt_status VARCHAR(30);
      ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS delivery_receipt_notes TEXT;
      ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS delivery_received_at TIMESTAMPTZ;
      ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS delivery_received_by VARCHAR(255);

      -- Garantir colunas de função acumulada de Aprovador na tabela users
      ALTER TABLE users ADD COLUMN IF NOT EXISTS is_approver BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS approver_level VARCHAR(50);

      -- Tabela de controle de ausência automática dos aprovadores (configurada pelo DEV)
      CREATE TABLE IF NOT EXISTS approver_settings (
        approver_name VARCHAR(50) PRIMARY KEY,
        is_absent BOOLEAN NOT NULL DEFAULT false,
        reason TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_by VARCHAR(255)
      );

      INSERT INTO approver_settings (approver_name, is_absent)
      VALUES ('Fernando', false), ('Eduardo', false), ('Luiz', false)
      ON CONFLICT (approver_name) DO NOTHING;

      -- Tabela de projetos / operações destino (gerenciável pelo DEV)
      CREATE TABLE IF NOT EXISTS projects (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(120) NOT NULL UNIQUE,
        color VARCHAR(30) NOT NULL DEFAULT 'indigo',
        active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_by VARCHAR(255)
      );

      -- Tabela de controle de migrações automáticas
      CREATE TABLE IF NOT EXISTS app_migrations (
        id VARCHAR(100) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    // Carga inicial única dos projetos / operações padrão
    const seedProjectsMigration = await pool.query(
      "SELECT id FROM app_migrations WHERE id = 'seed_default_projects_v1'"
    );
    if (seedProjectsMigration.rows.length === 0) {
      await pool.query(`
        INSERT INTO projects (id, name, color, active, created_by)
        VALUES
          ('proj-cielo', 'Cielo', 'sky', true, 'Sistema'),
          ('proj-claro', 'Claro', 'red', true, 'Sistema'),
          ('proj-vivo', 'VIVO', 'purple', true, 'Sistema'),
          ('proj-tim', 'TIM', 'blue', true, 'Sistema'),
          ('proj-alloha', 'Alloha', 'amber', true, 'Sistema'),
          ('proj-manut-eng', 'Manutenção/Engenharia', 'emerald', true, 'Sistema')
        ON CONFLICT (name) DO NOTHING;
      `);
      await pool.query(
        "INSERT INTO app_migrations (id) VALUES ('seed_default_projects_v1') ON CONFLICT (id) DO NOTHING;"
      );
    }

    // 1. Limpeza de todas as solicitações antigas/simuladas do sistema
    const clearRequestsMigration = await pool.query(
      "SELECT id FROM app_migrations WHERE id = 'clean_all_requests_v1'"
    );
    if (clearRequestsMigration.rows.length === 0) {
      console.log('[PostgreSQL] Executando limpeza geral de todas as solicitações antigas e logs de auditoria...');
      await pool.query('DELETE FROM system_logs;');
      await pool.query('DELETE FROM purchase_requests;');
      await pool.query("INSERT INTO app_migrations (id) VALUES ('clean_all_requests_v1');");
      console.log('[PostgreSQL] Todas as solicitações foram excluídas com sucesso!');
    }

    // 2. Limpeza de usuários de teste (mantendo exclusivamente o Master)
    const clearUsersMigration = await pool.query(
      "SELECT id FROM app_migrations WHERE id = 'clean_non_master_users_v1'"
    );
    if (clearUsersMigration.rows.length === 0) {
      console.log('[PostgreSQL] Limpando usuários de teste (mantendo apenas o Master)...');
      await pool.query("DELETE FROM users WHERE role != 'master' AND id != 'user-master-dev';");
      await pool.query("INSERT INTO app_migrations (id) VALUES ('clean_non_master_users_v1');");
      console.log('[PostgreSQL] Usuários limpos com sucesso!');
    }

    // Garantir existência e integridade do Usuário Master
    const masterUser = {
      id: 'user-master-dev',
      name: 'Desenvolvedor Master',
      email: 'dev@empresa.com',
      role: 'master',
      sector: 'TI',
      position: 'Desenvolvedor & Administrador Geral do Sistema'
    };

    await pool.query(
      `INSERT INTO users (id, name, email, role, sector, position, password)
       VALUES ($1, $2, $3, $4, $5, $6, '123456')
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         role = EXCLUDED.role,
         sector = EXCLUDED.sector,
         position = EXCLUDED.position`,
      [masterUser.id, masterUser.name, masterUser.email, masterUser.role, masterUser.sector, masterUser.position]
    );

    // Sincronizar registro com as variáveis de ambiente ou padrões da UOL Host (limpa seeds antigos do Poste.io/CapRover)
    const envHost = process.env.SMTP_HOST || 'smtps.uhserver.com';
    const envPort = parseInt(process.env.SMTP_PORT || '465', 10);
    const envSecure = process.env.SMTP_SECURE === 'true' || envPort === 465;
    const envUser = process.env.SMTP_USER || 'nexus@ctdisystem.com.br';
    const envPass = process.env.SMTP_PASS || 'Ctdi@2026!';
    const envFrom = process.env.SMTP_FROM || 'Nexus CTDI <nexus@ctdisystem.com.br>';
    const envTest = process.env.EMAIL_OVERRIDE_TO || 'apongeluppi@ctdi.com';

    await pool.query(
      `INSERT INTO smtp_settings (id, enabled, host, port, secure, user_account, pass_account, from_name, test_recipient, updated_at)
       VALUES ('default', true, $1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (id) DO UPDATE SET
         host = CASE WHEN smtp_settings.host = 'mail.ctdibrasil.com.br' OR smtp_settings.host = 'srv-captain--mail' OR smtp_settings.host = 'srv-captain--mailserver' THEN EXCLUDED.host ELSE smtp_settings.host END,
         port = CASE WHEN smtp_settings.host = 'mail.ctdibrasil.com.br' OR smtp_settings.host = 'srv-captain--mail' OR smtp_settings.port = 25 THEN EXCLUDED.port ELSE smtp_settings.port END,
         secure = CASE WHEN smtp_settings.host = 'mail.ctdibrasil.com.br' OR smtp_settings.host = 'srv-captain--mail' THEN EXCLUDED.secure ELSE smtp_settings.secure END,
         user_account = CASE WHEN smtp_settings.user_account = 'nexus@ctdibrasil.com.br' THEN EXCLUDED.user_account ELSE smtp_settings.user_account END,
         pass_account = CASE WHEN (smtp_settings.pass_account = '' OR smtp_settings.user_account = 'nexus@ctdibrasil.com.br') AND EXCLUDED.pass_account <> '' THEN EXCLUDED.pass_account ELSE smtp_settings.pass_account END,
         from_name = CASE WHEN smtp_settings.from_name LIKE '%@ctdibrasil.com.br%' THEN EXCLUDED.from_name ELSE smtp_settings.from_name END,
         updated_at = NOW()`,
      [envHost, envPort, envSecure, envUser, envPass, envFrom, envTest]
    );

    console.log(`[PostgreSQL] Migração e estrutura inicial do banco ${dbName} validadas com sucesso!`);
  } catch (error: any) {
    console.error('[PostgreSQL] Erro ao executar migração automática:', error.message);
  }
}

if (process.argv[1] && (process.argv[1].includes('migrate') || process.argv[1] === fileURLToPath(import.meta.url))) {
  runAutoMigrations().then(() => {
    pool.end();
  });
}

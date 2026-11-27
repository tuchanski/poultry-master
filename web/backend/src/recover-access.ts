import { existsSync, realpathSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureRecoveryTable, createRecoveryCode } from "./recovery.js";

// Este utilitário abre apenas o banco: não importa o servidor nem interrompe trabalhos.
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const directory = path.resolve(
  process.env.POULTRY_WEB_DATA || path.join(root, "web/.local"),
);
const file = path.join(directory, "poultry.sqlite");
if (!existsSync(file)) {
  console.error(
    "Banco local não encontrado. Abra o sistema e cadastre o administrador primeiro.",
  );
  process.exitCode = 1;
} else {
  const database = new DatabaseSync(
    path.join(realpathSync(directory), "poultry.sqlite"),
  );
  try {
    database.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
    const users = database.prepare("SELECT id,email FROM users").all() as {
      id: string;
      email: string;
    }[];
    if (users.length !== 1)
      throw new Error(
        "Não foi encontrada uma única conta de administrador para recuperar.",
      );
    ensureRecoveryTable(database);
    database.exec("BEGIN IMMEDIATE");
    try {
      const result = createRecoveryCode(database, users[0].id);
      database.exec("DELETE FROM login_attempts");
      database.exec("COMMIT");
      console.log(`E-mail cadastrado: ${users[0].email}`);
      console.log(`Código de recuperação: ${result.code}`);
      console.log(
        "Válido por 15 minutos e para um único uso. Gerar outro código invalida o anterior.",
      );
      console.log(
        'Na tela de login, clique em "Esqueci meu acesso" e escolha uma nova senha.',
      );
      console.log(
        "As análises, configurações e verificações serão preservadas.",
      );
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    database.close();
  }
}

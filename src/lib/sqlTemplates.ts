import type { TaskSqlChangeType, TaskWorkspaceDoc } from "./types";

export type SqlDialect = "MySQL" | "Oracle" | "PostgreSQL";

export type SqlPresetId =
  | "ddl_create_table"
  | "ddl_add_column"
  | "ddl_modify_column"
  | "ddl_add_index"
  | "dml_insert"
  | "dml_update"
  | "dml_delete";

export interface SqlPresetMeta {
  id: SqlPresetId;
  sqlType: TaskSqlChangeType;
  label: string;
  shortDesc: string;
  needsColumn: boolean;
  defaultTopicSuffix: string;
}

export const SQL_PRESETS: SqlPresetMeta[] = [
  {
    id: "ddl_create_table",
    sqlType: "ddl",
    label: "新建表 (CREATE TABLE)",
    shortDesc: "新建业务表，回滚对应 DROP TABLE",
    needsColumn: false,
    defaultTopicSuffix: "create_table",
  },
  {
    id: "ddl_add_column",
    sqlType: "ddl",
    label: "新增字段 (ADD COLUMN)",
    shortDesc: "表新增列，回滚对应 DROP COLUMN",
    needsColumn: true,
    defaultTopicSuffix: "add_col",
  },
  {
    id: "ddl_modify_column",
    sqlType: "ddl",
    label: "修改字段 (MODIFY COLUMN)",
    shortDesc: "变更字段类型/长度，回滚恢复原定义",
    needsColumn: true,
    defaultTopicSuffix: "modify_col",
  },
  {
    id: "ddl_add_index",
    sqlType: "ddl",
    label: "新增索引 (CREATE INDEX)",
    shortDesc: "新建普通/唯一索引，回滚对应 DROP INDEX",
    needsColumn: true,
    defaultTopicSuffix: "add_idx",
  },
  {
    id: "dml_insert",
    sqlType: "dml",
    label: "新增数据 (INSERT)",
    shortDesc: "字典/配置初始化，回滚按主键或唯一键 DELETE",
    needsColumn: false,
    defaultTopicSuffix: "insert_data",
  },
  {
    id: "dml_update",
    sqlType: "dml",
    label: "更新数据 (UPDATE)",
    shortDesc: "先备份受影响数据再更新，回滚按备份表还原",
    needsColumn: true,
    defaultTopicSuffix: "update_data",
  },
  {
    id: "dml_delete",
    sqlType: "dml",
    label: "删除数据 (DELETE)",
    shortDesc: "先建备份表再删除，回滚从备份表 INSERT 恢复",
    needsColumn: false,
    defaultTopicSuffix: "delete_data",
  },
];

export interface BuildSqlTemplateOptions {
  presetId: SqlPresetId;
  dialect: SqlDialect;
  tableName: string;
  columnName?: string;
  columnType?: string;
  comment?: string;
  taskCode?: string;
}

function compactDateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function cleanIdent(raw: string | undefined, fallback: string): string {
  const v = (raw || "").trim().replace(/[^a-zA-Z0-9_.$`"]/g, "");
  return v || fallback;
}

function stripQuotes(ident: string): string {
  return ident.replace(/^[`"[]+|[`"\]]+$/g, "");
}

function escapeSqlStr(s: string): string {
  return s.replace(/'/g, "''");
}

export function buildSqlTemplatePair(opts: BuildSqlTemplateOptions): {
  forwardSql: string;
  rollbackSql: string;
} {
  const tbl = cleanIdent(opts.tableName, "t_biz_demo");
  const plainTbl = stripQuotes(tbl).replace(/\./g, "_");
  const col = cleanIdent(opts.columnName, "biz_status");
  const plainCol = stripQuotes(col);
  const colType =
    (opts.columnType || "").trim() ||
    (opts.dialect === "Oracle" ? "VARCHAR2(64)" : "VARCHAR(64)");
  const commentText = escapeSqlStr((opts.comment || "").trim() || "业务变更字段");
  const dateTag = compactDateStamp();
  const bakTable = `bak_${plainTbl}_${dateTag}`;
  const idxName = `idx_${plainTbl}_${plainCol}`;

  switch (opts.presetId) {
    case "ddl_create_table": {
      if (opts.dialect === "Oracle") {
        return {
          forwardSql: [
            `CREATE TABLE ${tbl} (`,
            `    id NUMBER(19) NOT NULL,`,
            `    biz_code VARCHAR2(64) NOT NULL,`,
            `    biz_name VARCHAR2(128) DEFAULT '' NOT NULL,`,
            `    status NUMBER(2) DEFAULT 1 NOT NULL,`,
            `    created_at TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,`,
            `    updated_at TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,`,
            `    CONSTRAINT pk_${plainTbl} PRIMARY KEY (id)`,
            `);`,
            `COMMENT ON TABLE ${tbl} IS '${commentText}';`,
            `COMMENT ON COLUMN ${tbl}.biz_code IS '业务编码';`,
            `COMMENT ON COLUMN ${tbl}.biz_name IS '业务名称';`,
            `CREATE INDEX idx_${plainTbl}_biz_code ON ${tbl} (biz_code);`,
          ].join("\n"),
          rollbackSql: [
            `-- 回滚建表（请确认表内无需要保留的生产数据后再执行）`,
            `DROP INDEX idx_${plainTbl}_biz_code;`,
            `DROP TABLE ${tbl};`,
          ].join("\n"),
        };
      }
      if (opts.dialect === "PostgreSQL") {
        return {
          forwardSql: [
            `CREATE TABLE IF NOT EXISTS ${tbl} (`,
            `    id BIGSERIAL PRIMARY KEY,`,
            `    biz_code VARCHAR(64) NOT NULL,`,
            `    biz_name VARCHAR(128) NOT NULL DEFAULT '',`,
            `    status SMALLINT NOT NULL DEFAULT 1,`,
            `    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,`,
            `    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`,
            `);`,
            `COMMENT ON TABLE ${tbl} IS '${commentText}';`,
            `CREATE INDEX IF NOT EXISTS idx_${plainTbl}_biz_code ON ${tbl} (biz_code);`,
          ].join("\n"),
          rollbackSql: [
            `-- 回滚建表（请确认表内无需要保留的生产数据后再执行）`,
            `DROP INDEX IF EXISTS idx_${plainTbl}_biz_code;`,
            `DROP TABLE IF EXISTS ${tbl};`,
          ].join("\n"),
        };
      }
      return {
        forwardSql: [
          `CREATE TABLE IF NOT EXISTS \`${plainTbl}\` (`,
          `    \`id\` BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键ID',`,
          `    \`biz_code\` VARCHAR(64) NOT NULL COMMENT '业务编码',`,
          `    \`biz_name\` VARCHAR(128) NOT NULL DEFAULT '' COMMENT '业务名称',`,
          `    \`status\` TINYINT NOT NULL DEFAULT 1 COMMENT '状态(1-有效,0-无效)',`,
          `    \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',`,
          `    \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',`,
          `    PRIMARY KEY (\`id\`),`,
          `    KEY \`idx_${plainTbl}_biz_code\` (\`biz_code\`)`,
          `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='${commentText}';`,
        ].join("\n"),
        rollbackSql: [
          `-- 回滚建表（请确认表内无需要保留的生产数据后再执行）`,
          `DROP TABLE IF EXISTS \`${plainTbl}\`;`,
        ].join("\n"),
      };
    }

    case "ddl_add_column": {
      if (opts.dialect === "Oracle") {
        return {
          forwardSql: [
            `ALTER TABLE ${tbl} ADD (${col} ${colType} DEFAULT '' NOT NULL);`,
            `COMMENT ON COLUMN ${tbl}.${col} IS '${commentText}';`,
          ].join("\n"),
          rollbackSql: `ALTER TABLE ${tbl} DROP COLUMN ${col};`,
        };
      }
      if (opts.dialect === "PostgreSQL") {
        return {
          forwardSql: [
            `ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS ${col} ${colType} NOT NULL DEFAULT '';`,
            `COMMENT ON COLUMN ${tbl}.${col} IS '${commentText}';`,
          ].join("\n"),
          rollbackSql: `ALTER TABLE ${tbl} DROP COLUMN IF EXISTS ${col};`,
        };
      }
      return {
        forwardSql: `ALTER TABLE \`${plainTbl}\` ADD COLUMN \`${plainCol}\` ${colType} NOT NULL DEFAULT '' COMMENT '${commentText}';`,
        rollbackSql: `ALTER TABLE \`${plainTbl}\` DROP COLUMN \`${plainCol}\`;`,
      };
    }

    case "ddl_modify_column": {
      if (opts.dialect === "Oracle") {
        return {
          forwardSql: [
            `-- 请先通过 DESC ${tbl} 或 USER_TAB_COLUMNS 核对原字段长度与约束`,
            `ALTER TABLE ${tbl} MODIFY (${col} ${colType});`,
          ].join("\n"),
          rollbackSql: [
            `-- 将字段还原为变更前的原始类型/长度（上线前请替换为实际旧定义）`,
            `ALTER TABLE ${tbl} MODIFY (${col} VARCHAR2(32));`,
          ].join("\n"),
        };
      }
      if (opts.dialect === "PostgreSQL") {
        return {
          forwardSql: [
            `ALTER TABLE ${tbl} ALTER COLUMN ${col} TYPE ${colType};`,
            `COMMENT ON COLUMN ${tbl}.${col} IS '${commentText}';`,
          ].join("\n"),
          rollbackSql: [
            `-- 将字段还原为变更前的原始类型/长度（上线前请替换为实际旧定义）`,
            `ALTER TABLE ${tbl} ALTER COLUMN ${col} TYPE VARCHAR(32);`,
          ].join("\n"),
        };
      }
      return {
        forwardSql: `ALTER TABLE \`${plainTbl}\` MODIFY COLUMN \`${plainCol}\` ${colType} NOT NULL DEFAULT '' COMMENT '${commentText}';`,
        rollbackSql: [
          `-- 将字段还原为变更前的原始定义（上线前请对照 SHOW CREATE TABLE ${plainTbl} 确认旧定义）`,
          `ALTER TABLE \`${plainTbl}\` MODIFY COLUMN \`${plainCol}\` VARCHAR(32) NOT NULL DEFAULT '' COMMENT '${commentText}';`,
        ].join("\n"),
      };
    }

    case "ddl_add_index": {
      if (opts.dialect === "Oracle") {
        return {
          forwardSql: `CREATE INDEX ${idxName} ON ${tbl} (${col});`,
          rollbackSql: `DROP INDEX ${idxName};`,
        };
      }
      if (opts.dialect === "PostgreSQL") {
        return {
          forwardSql: `CREATE INDEX IF NOT EXISTS ${idxName} ON ${tbl} (${col});`,
          rollbackSql: `DROP INDEX IF EXISTS ${idxName};`,
        };
      }
      return {
        forwardSql: `ALTER TABLE \`${plainTbl}\` ADD INDEX \`${idxName}\` (\`${plainCol}\`);`,
        rollbackSql: `ALTER TABLE \`${plainTbl}\` DROP INDEX \`${idxName}\`;`,
      };
    }

    case "dml_insert": {
      const codeVal = escapeSqlStr((opts.taskCode || "DEMO_01").trim() || "DEMO_01");
      if (opts.dialect === "Oracle") {
        return {
          forwardSql: [
            `INSERT INTO ${tbl} (id, biz_code, biz_name, status, created_at)`,
            `VALUES (10001, '${codeVal}', '${commentText}', 1, SYSTIMESTAMP);`,
            `COMMIT;`,
          ].join("\n"),
          rollbackSql: [
            `DELETE FROM ${tbl}`,
            `WHERE biz_code = '${codeVal}';`,
            `COMMIT;`,
          ].join("\n"),
        };
      }
      return {
        forwardSql: [
          `INSERT INTO ${tbl} (biz_code, biz_name, status, created_at)`,
          `VALUES ('${codeVal}', '${commentText}', 1, CURRENT_TIMESTAMP);`,
        ].join("\n"),
        rollbackSql: [
          `DELETE FROM ${tbl}`,
          `WHERE biz_code = '${codeVal}';`,
        ].join("\n"),
      };
    }

    case "dml_update": {
      if (opts.dialect === "Oracle") {
        return {
          forwardSql: [
            `-- 步骤1：更新前先备份受影响行，保障可精准回滚`,
            `CREATE TABLE ${bakTable} AS`,
            `SELECT * FROM ${tbl}`,
            `WHERE id IN (10001);`,
            ``,
            `-- 步骤2：执行目标更新（请核对 WHERE 条件与影响行数）`,
            `UPDATE ${tbl}`,
            `SET ${col} = 'NEW_VALUE',`,
            `    updated_at = SYSTIMESTAMP`,
            `WHERE id IN (10001);`,
            `COMMIT;`,
          ].join("\n"),
          rollbackSql: [
            `-- 从备份表还原被更新的字段值`,
            `UPDATE ${tbl} t`,
            `SET t.${col} = (SELECT b.${col} FROM ${bakTable} b WHERE b.id = t.id),`,
            `    t.updated_at = (SELECT b.updated_at FROM ${bakTable} b WHERE b.id = t.id)`,
            `WHERE EXISTS (SELECT 1 FROM ${bakTable} b WHERE b.id = t.id);`,
            `COMMIT;`,
            `-- 确认业务恢复无误后可清理备份表：`,
            `-- DROP TABLE ${bakTable};`,
          ].join("\n"),
        };
      }
      if (opts.dialect === "PostgreSQL") {
        return {
          forwardSql: [
            `-- 步骤1：更新前先备份受影响行`,
            `CREATE TABLE ${bakTable} AS`,
            `SELECT * FROM ${tbl}`,
            `WHERE id IN (10001);`,
            ``,
            `-- 步骤2：执行目标更新`,
            `UPDATE ${tbl}`,
            `SET ${col} = 'NEW_VALUE',`,
            `    updated_at = CURRENT_TIMESTAMP`,
            `WHERE id IN (10001);`,
          ].join("\n"),
          rollbackSql: [
            `-- 从备份表还原被更新的字段值`,
            `UPDATE ${tbl} AS t`,
            `SET ${col} = b.${col},`,
            `    updated_at = b.updated_at`,
            `FROM ${bakTable} AS b`,
            `WHERE t.id = b.id;`,
            `-- 确认业务恢复无误后可清理备份表：`,
            `-- DROP TABLE IF EXISTS ${bakTable};`,
          ].join("\n"),
        };
      }
      return {
        forwardSql: [
          `-- 步骤1：更新前先备份受影响行，保障可精准回滚`,
          `CREATE TABLE \`${bakTable}\` AS`,
          `SELECT * FROM \`${plainTbl}\``,
          `WHERE id IN (10001);`,
          ``,
          `-- 步骤2：执行目标更新（上线前请核对 WHERE 条件）`,
          `UPDATE \`${plainTbl}\``,
          `SET \`${plainCol}\` = 'NEW_VALUE',`,
          `    \`updated_at\` = NOW()`,
          `WHERE id IN (10001);`,
        ].join("\n"),
        rollbackSql: [
          `-- 从备份表还原被更新的字段值`,
          `UPDATE \`${plainTbl}\` t`,
          `INNER JOIN \`${bakTable}\` b ON t.id = b.id`,
          `SET t.\`${plainCol}\` = b.\`${plainCol}\`,`,
          `    t.\`updated_at\` = b.\`updated_at\`;`,
          `-- 确认业务恢复无误后可清理备份表：`,
          `-- DROP TABLE IF EXISTS \`${bakTable}\`;`,
        ].join("\n"),
      };
    }

    case "dml_delete": {
      const commitTail = opts.dialect === "Oracle" ? "\nCOMMIT;" : "";
      const dropBak =
        opts.dialect === "Oracle"
          ? `-- DROP TABLE ${bakTable};`
          : `-- DROP TABLE IF EXISTS ${bakTable};`;
      return {
        forwardSql: [
          `-- 步骤1：删除前先完整备份待删数据`,
          `CREATE TABLE ${bakTable} AS`,
          `SELECT * FROM ${tbl}`,
          `WHERE id IN (10001);`,
          ``,
          `-- 步骤2：执行条件删除（务必确认 WHERE 条件与备份行数一致）`,
          `DELETE FROM ${tbl}`,
          `WHERE id IN (10001);${commitTail}`,
        ].join("\n"),
        rollbackSql: [
          `-- 从备份表恢复已删除的记录`,
          `INSERT INTO ${tbl}`,
          `SELECT * FROM ${bakTable};${commitTail}`,
          `-- 确认业务恢复无误后可清理备份表：`,
          dropBak,
        ].join("\n"),
      };
    }
  }
}

function stripSqlComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\r\n]*/g, " ")
    .trim();
}

export function deriveRollbackSql(
  sqlType: TaskSqlChangeType,
  forwardSql: string,
  dialect: SqlDialect,
  fallbackTable = "t_biz_demo",
): string {
  const statements = forwardSql
    .split(";")
    .map((s) => stripSqlComments(s))
    .filter((s) => s.length > 0 && !/^(COMMIT|BEGIN|START\s+TRANSACTION|USE\s+)/i.test(s));

  if (statements.length === 0) {
    return `-- 请先填写正向 ${sqlType.toUpperCase()} SQL，再点击自动推导回滚脚本`;
  }

  const dateTag = compactDateStamp();
  const rollbackBlocks: string[] = [];

  // Reverse execution order for rollback safety
  for (const rawStmt of [...statements].reverse()) {
    const stmt = rawStmt.replace(/\s+/g, " ").trim();

    // 1. CREATE TABLE [IF NOT EXISTS] tbl
    const createTableMatch = stmt.match(
      /^CREATE\s+(?:TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([`"[\]\w.]+)/i,
    );
    if (createTableMatch) {
      const tbl = createTableMatch[1];
      // Skip backup tables created during DML pre-backup
      if (/^[`"[]?bak_/i.test(tbl)) {
        rollbackBlocks.push(`-- 恢复验证完成后可按需清理备份表：\n-- DROP TABLE ${dialect === "Oracle" ? "" : "IF EXISTS "}${tbl};`);
      } else {
        rollbackBlocks.push(
          dialect === "Oracle" ? `DROP TABLE ${tbl};` : `DROP TABLE IF EXISTS ${tbl};`,
        );
      }
      continue;
    }

    // 2. CREATE [UNIQUE] INDEX [IF NOT EXISTS] idx ON tbl
    const createIdxMatch = stmt.match(
      /^CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?([`"[\]\w.]+)\s+ON\s+([`"[\]\w.]+)/i,
    );
    if (createIdxMatch) {
      const idx = createIdxMatch[1];
      const tbl = createIdxMatch[2];
      if (dialect === "MySQL") {
        rollbackBlocks.push(`DROP INDEX ${idx} ON ${tbl};`);
      } else if (dialect === "PostgreSQL") {
        rollbackBlocks.push(`DROP INDEX IF EXISTS ${idx};`);
      } else {
        rollbackBlocks.push(`DROP INDEX ${idx};`);
      }
      continue;
    }

    // 3. ALTER TABLE tbl ADD [UNIQUE] INDEX|KEY idx
    const alterAddIdxMatch = stmt.match(
      /^ALTER\s+TABLE\s+([`"[\]\w.]+)\s+ADD\s+(?:UNIQUE\s+)?(?:INDEX|KEY)\s+([`"[\]\w.]+)/i,
    );
    if (alterAddIdxMatch) {
      const tbl = alterAddIdxMatch[1];
      const idx = alterAddIdxMatch[2];
      rollbackBlocks.push(`ALTER TABLE ${tbl} DROP INDEX ${idx};`);
      continue;
    }

    // 4. ALTER TABLE tbl ADD [COLUMN] [IF NOT EXISTS] col ...
    const alterAddColMatch = stmt.match(
      /^ALTER\s+TABLE\s+([`"[\]\w.]+)\s+ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?\(?\s*([`"[\]\w]+)/i,
    );
    if (alterAddColMatch) {
      const tbl = alterAddColMatch[1];
      const col = alterAddColMatch[2];
      rollbackBlocks.push(
        dialect === "PostgreSQL"
          ? `ALTER TABLE ${tbl} DROP COLUMN IF EXISTS ${col};`
          : `ALTER TABLE ${tbl} DROP COLUMN ${col};`,
      );
      continue;
    }

    // 5. ALTER TABLE tbl MODIFY|CHANGE|ALTER [COLUMN] col ...
    const alterModColMatch = stmt.match(
      /^ALTER\s+TABLE\s+([`"[\]\w.]+)\s+(?:MODIFY|CHANGE|ALTER)\s+(?:COLUMN\s+)?\(?\s*([`"[\]\w]+)/i,
    );
    if (alterModColMatch) {
      const tbl = alterModColMatch[1];
      const col = alterModColMatch[2];
      rollbackBlocks.push(
        [
          `-- 请将 ${tbl}.${col} 还原为上线前的原始字段定义`,
          dialect === "PostgreSQL"
            ? `ALTER TABLE ${tbl} ALTER COLUMN ${col} TYPE /* 原类型 */;`
            : dialect === "Oracle"
              ? `ALTER TABLE ${tbl} MODIFY (${col} /* 原类型与约束 */);`
              : `ALTER TABLE ${tbl} MODIFY COLUMN ${col} /* 原类型与注释 */;`,
        ].join("\n"),
      );
      continue;
    }

    // 6. INSERT [INTO] tbl (c1, c2) VALUES (v1, v2)
    const insertMatch = stmt.match(
      /^INSERT\s+(?:IGNORE\s+)?INTO\s+([`"[\]\w.]+)\s*(?:\(([^)]+)\))?\s*VALUES\s*\(([^)]+)\)/i,
    );
    if (insertMatch) {
      const tbl = insertMatch[1];
      const cols = insertMatch[2]?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
      const vals = insertMatch[3]?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
      if (cols.length > 0 && vals.length > 0) {
        rollbackBlocks.push(
          `-- 请核对删除条件为唯一键/主键\nDELETE FROM ${tbl} WHERE ${cols[0]} = ${vals[0]};`,
        );
      } else {
        rollbackBlocks.push(
          `-- 请补充精准的主键/唯一键删除条件\nDELETE FROM ${tbl} WHERE /* 条件 */ 1 = 0;`,
        );
      }
      continue;
    }

    // 7. UPDATE tbl SET ... [WHERE ...]
    const updateMatch = stmt.match(
      /^UPDATE\s+([`"[\]\w.]+)\s+SET\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+))?$/i,
    );
    if (updateMatch) {
      const tbl = updateMatch[1];
      const plainTbl = stripQuotes(tbl).replace(/\./g, "_");
      const whereClause = updateMatch[3]?.trim() || "/* 请补充原 UPDATE 的 WHERE 条件 */ 1 = 0";
      rollbackBlocks.push(
        [
          `-- 请核对备份表 bak_${plainTbl}_${dateTag} 或将 SET 字段改回原值`,
          `UPDATE ${tbl}`,
          `SET /* 字段 = 原值 */`,
          `WHERE ${whereClause};`,
        ].join("\n"),
      );
      continue;
    }

    // 8. DELETE FROM tbl [WHERE ...]
    const deleteMatch = stmt.match(
      /^DELETE\s+FROM\s+([`"[\]\w.]+)(?:\s+WHERE\s+([\s\S]+))?$/i,
    );
    if (deleteMatch) {
      const tbl = deleteMatch[1];
      const plainTbl = stripQuotes(tbl).replace(/\./g, "_");
      const whereClause = deleteMatch[2]?.trim();
      rollbackBlocks.push(
        [
          `-- 从删除前备份表恢复数据`,
          `INSERT INTO ${tbl}`,
          `SELECT * FROM bak_${plainTbl}_${dateTag}${whereClause ? `\nWHERE ${whereClause}` : ""};`,
        ].join("\n"),
      );
      continue;
    }

    // 9. COMMENT ON ... (no rollback needed)
    if (/^COMMENT\s+ON\s+/i.test(stmt)) {
      continue;
    }

    // Fallback for unrecognized custom SQL
    rollbackBlocks.push(
      `-- 未自动识别的 ${sqlType.toUpperCase()} 语句，请人工编写对应回滚逻辑（涉及表参考：${fallbackTable}）：\n-- 原语句: ${stmt.slice(0, 120)}`,
    );
  }

  if (rollbackBlocks.length === 0) {
    return `-- 未解析出可自动推导的回滚语句，请补充 ${sqlType.toUpperCase()} 回滚 SQL`;
  }

  if (dialect === "Oracle" && sqlType === "dml") {
    rollbackBlocks.push("COMMIT;");
  }

  return rollbackBlocks.join("\n\n");
}

/**
 * Given a structured DDL/DML SQL doc, find its paired rollback (or forward) SQL doc.
 */
export function findPairedSqlDoc(
  docs: TaskWorkspaceDoc[],
  current: TaskWorkspaceDoc | undefined,
): TaskWorkspaceDoc | undefined {
  if (!current) return undefined;
  const { category, label } = current;
  if (category === "sql_ddl") {
    const rbName = label.replace(/\.sql$/i, "_rollback.sql");
    return docs.find((d) => d.category === "sql_ddl_rollback" && d.label === rbName);
  }
  if (category === "sql_ddl_rollback") {
    const fwdName = label.replace(/_rollback\.sql$/i, ".sql");
    return docs.find((d) => d.category === "sql_ddl" && d.label === fwdName);
  }
  if (category === "sql_dml") {
    const rbName = label.replace(/\.sql$/i, "_rollback.sql");
    return docs.find((d) => d.category === "sql_dml_rollback" && d.label === rbName);
  }
  if (category === "sql_dml_rollback") {
    const fwdName = label.replace(/_rollback\.sql$/i, ".sql");
    return docs.find((d) => d.category === "sql_dml" && d.label === fwdName);
  }
  return undefined;
}

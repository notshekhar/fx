/** The words completion offers: the ones people write, not every word the databases reserve. */
export const SQL_KEYWORDS: readonly string[] = (
  "SELECT FROM WHERE AND OR NOT IN IS NULL LIKE ILIKE BETWEEN EXISTS CASE WHEN THEN ELSE END AS DISTINCT ALL ANY " +
  "JOIN LEFT RIGHT INNER FULL OUTER CROSS NATURAL LATERAL ON USING GROUP BY ORDER HAVING LIMIT OFFSET ASC DESC NULLS FIRST LAST " +
  "UNION INTERSECT EXCEPT WITH RECURSIVE OVER PARTITION WINDOW FILTER " +
  "INSERT INTO VALUES UPDATE SET DELETE RETURNING CONFLICT DO NOTHING REPLACE MERGE TRUNCATE " +
  "CREATE ALTER DROP TABLE VIEW MATERIALIZED INDEX UNIQUE DATABASE SEQUENCE FUNCTION PROCEDURE TRIGGER IF CASCADE RESTRICT " +
  "ADD RENAME TO DEFAULT PRIMARY REFERENCES GENERATED ALWAYS IDENTITY " +
  "BEGIN COMMIT ROLLBACK SAVEPOINT TRANSACTION EXPLAIN ANALYZE ANALYSE SHOW GRANT REVOKE CALL TRUE FALSE CURRENT_DATE CURRENT_TIMESTAMP"
).split(" ");

/** Functions Postgres, Redshift and MySQL all have. */
export const SQL_FUNCTIONS: readonly string[] = (
  "count sum avg min max coalesce nullif cast concat length lower upper trim replace substring round floor ceil abs mod greatest least " +
  "now extract row_number rank dense_rank lag lead first_value last_value"
).split(" ");

/** And the ones only one side has. */
export const POSTGRES_FUNCTIONS: readonly string[] = (
  "date_trunc to_char to_date to_timestamp string_agg array_agg json_agg jsonb_agg jsonb_build_object generate_series regexp_replace split_part age unnest"
).split(" ");
export const MYSQL_FUNCTIONS: readonly string[] = (
  "ifnull date_format str_to_date group_concat json_extract json_object json_arrayagg datediff date_add date_sub curdate unix_timestamp from_unixtime"
).split(" ");
/** All of SQLite's: it has neither `now()` nor `greatest()`. */
export const SQLITE_FUNCTIONS: readonly string[] = (
  "count sum total avg min max coalesce ifnull nullif iif cast concat length lower upper trim replace substr instr printf round floor ceil abs mod " +
  "date time datetime julianday unixepoch strftime group_concat json json_extract json_object json_group_array json_each random typeof hex changes last_insert_rowid " +
  "row_number rank dense_rank lag lead first_value last_value"
).split(" ");

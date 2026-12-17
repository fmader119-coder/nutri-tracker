declare module '*.sql' {
  const sql: string;
  export default sql;
}

declare module 'sql.js/dist/sql-wasm-browser.js' {
  import initSqlJs from 'sql.js';
  export default initSqlJs;
}

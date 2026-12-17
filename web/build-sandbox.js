const fs = require("node:fs");
const pkg = "node_modules/@electric-sql/pglite";
const out = "public/engine";
fs.mkdirSync(out, { recursive: true });
for (const file of fs.readdirSync(pkg + "/dist")) {
  if (/\.(js|wasm|data)$/.test(file)) {
    fs.copyFileSync(pkg + "/dist/" + file, out + "/" + file);
  }
}
fs.copyFileSync(pkg + "/LICENSE", out + "/LICENSE.txt");

// Every tab starts empty. Extract the fresh-install branch without psql commands.
const installer = fs.readFileSync("../install/driftguard.sql", "utf8");
const fresh = installer.match(/^\\else\s+([\s\S]+?)^\\endif\s+COMMIT;/m);
if (!fresh) throw new Error("Check the SQL installer's fresh-install branch");
fs.writeFileSync(out + "/install.sql", "BEGIN;\n" + fresh[1] + "COMMIT;");

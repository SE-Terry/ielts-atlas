// Lists every exported component of both sites, who uses it, and which native controls it holds.
import ts from "typescript"; import { readFileSync, readdirSync, writeFileSync } from "node:fs"; import { join, relative } from "node:path";
const root=process.cwd(); const files=[];
const walk=d=>{for(const e of readdirSync(d,{withFileTypes:true})){const p=join(d,e.name); if(e.isDirectory()){ if(!/node_modules|\.next|\.auth|^e2e/.test(e.name)) walk(p);} else if(/\.tsx$/.test(e.name)) files.push(p);}};
for(const d of ["apps/web/app","apps/web/components","apps/admin/app","apps/admin/components"]) walk(join(root,d));
const src=new Map(files.map(f=>[f,readFileSync(f,"utf8")])); const out=[];
for(const [f,s] of src){ const sf=ts.createSourceFile(f,s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 sf.forEachChild(n=>{ let name,body=n; if(ts.isFunctionDeclaration(n)&&n.name) name=n.name.text; else if(ts.isVariableStatement(n)){const d=n.declarationList.declarations[0]; if(d.initializer&&(ts.isArrowFunction(d.initializer)||ts.isFunctionExpression(d.initializer))) name=d.name.getText();}
  if(!name||!/^[A-Z][a-z]/.test(name)) return; const exported=(ts.getModifiers(n)??[]).some(m=>m.kind===ts.SyntaxKind.ExportKeyword); const t=body.getText();
  if(!/<\w|<>/.test(t)) return;
  const count=k=>(t.match(new RegExp(`<${k}[\\s>]`,"g"))??[]).length; const site=f.includes("/apps/admin/")?"portal":"learner";
  const users=[...src].filter(([g,x])=>g!==f?(exported&&new RegExp(`<${name}[\\s/>.]`).test(x)&&new RegExp(`import[^;]*\\b${name}\\b`).test(x)):false).map(([g])=>relative(root,g));
  const st=["disabled","aria-busy","aria-invalid","aria-expanded","aria-pressed","aria-selected","aria-current","focus-visible","hover:","pointer-coarse:"].filter(k=>t.includes(k));
  out.push({name,site,file:relative(root,f),line:sf.getLineAndCharacterOfPosition(n.getStart()).line+1,kind:/\/components\/ui\.tsx$/.test(f)?"primitive":/\/app\//.test(f)?"screen part":"shared",exported,props:(n.parameters??[])[0]?.type?.getText().replace(/\s+/g," ").slice(0,300)??null,native:Object.fromEntries(["button","select","input","textarea","dialog","details","table","audio","canvas","svg"].map(k=>[k,count(k)]).filter(([,c])=>c)),handles:st,usedIn:users});
 }); }
const raw=[]; for(const [f,s] of src) for(const k of ["select","dialog","table"]) for(const m of s.matchAll(new RegExp(`<${k}[\\s>]`,"g"))) raw.push({element:k,file:relative(root,f),line:s.slice(0,m.index).split("\n").length});
writeFileSync(process.argv[2],JSON.stringify({generatedFrom:"source",components:out,rawElements:raw},null,1));
console.log(out.length,"components;",out.filter(c=>c.kind==="primitive").length,"primitives; exported, unused outside their file:",out.filter(c=>c.exported&&!c.usedIn.length&&c.kind!=="screen part").map(c=>c.name).join(", ")); console.log("raw:",raw.map(r=>`${r.element} ${r.file}:${r.line}`).join("\n"));

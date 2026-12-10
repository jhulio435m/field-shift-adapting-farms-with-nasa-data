/** Extract existing bilingual UI messages without rewriting the interface. */
import ts from '../frontend/node_modules/typescript/lib/typescript.js';
import fs from 'node:fs';import path from 'node:path';
const root=path.resolve('frontend/src');const entries=new Set();
function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory()&&!['data','locales'].includes(e.name))walk(p);else if(/\.tsx?$/.test(p)){const s=ts.createSourceFile(p,fs.readFileSync(p,'utf8'),ts.ScriptTarget.Latest,true);function visit(n){
if(ts.isArrayLiteralExpression(n)){const a=n.elements;const last=a[a.length-1];if(a.length>=2&&last&&ts.isStringLiteralLike(last))entries.add(last.text);}
if(ts.isPropertyAssignment(n)&&n.name.getText(s)==='en'&&ts.isArrayLiteralExpression(n.initializer)){for(const a of n.initializer.elements)if(ts.isStringLiteralLike(a))entries.add(a.text);}
if(ts.isCallExpression(n)&&['tr','t'].includes(n.expression.getText(s))){const a=n.arguments[n.expression.getText(s)==='tr'?2:1];if(a){if(ts.isStringLiteralLike(a))entries.add(a.text);else if(ts.isTemplateExpression(a)){let key=a.head.text;a.templateSpans.forEach((x,i)=>key+=`{{${i}}}`+x.literal.text);entries.add(key);}}}ts.forEachChild(n,visit)}visit(s)}}}
walk(root);fs.writeFileSync('/tmp/yacha-ui-messages.json',JSON.stringify([...entries],null,2));console.log(`${entries.size} UI messages extracted`);

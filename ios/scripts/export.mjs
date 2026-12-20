import {readFileSync, writeFileSync, readdirSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {runInNewContext} from 'node:vm'
const read = name => readFileSync(new URL('../../frontend/src/'+name, import.meta.url),'utf8')
const save = (name,data) => writeFileSync(new URL('../Kotoba/Resources/'+name+'.json',import.meta.url),JSON.stringify(data))
function extract(source, expression) {
  const code = source.replace(/^import .*$/gm,'').replace(/^export /gm,'')
  return runInNewContext(stripTypeScriptTypes(code)+'\n;('+expression+')',{}, {timeout:2000})
}
save('entries',extract(read('dict/data.ts'),'[...WORDS,...GRAMMAR]'))
save('rules',extract(read('dict/conjugate.ts')+'\n'+read('dict/search.ts').split('function deinflect')[0],'RULES'))
save('easy',extract(read('furigana.ts').split('export function useFurigana')[0],'[...EASY]'))
const built=extract(read('media/listening.ts').split('const FILES')[0],'BUILT_IN')
import {pathToFileURL} from 'node:url'
const dir=process.argv[2] ? pathToFileURL(process.argv[2]+'/') : new URL('../../frontend/src/media/listening/',import.meta.url)
const files=readdirSync(dir).filter(f=>f.endsWith('.json')).sort().map(f=>JSON.parse(readFileSync(new URL(f,dir))))
save('listening',[...built.filter(b=>!files.some(f=>f.slug===b.slug)),...files])
save('realia',extract(read('media/realia.ts'),'REALIA'))

import {z} from 'zod';

export const schema=z.object({});
const version=z.string().regex(/^\d+\.\d+\.\d+$/);
const documentSchema=z.object({
  html:z.string().refine(html=>html.trim().length>0),
  version,
  modelVersion:version,
  sourceCommit:z.string().regex(/^[a-f0-9]{40}$/),
  builtAt:z.string().refine(date=>Number.isFinite(Date.parse(date)))
});
export type OutputType=z.infer<typeof documentSchema>;

export async function getChessDocument(signal?:AbortSignal):Promise<OutputType> {
  const response=await fetch('/_api/chess-document',{signal,cache:'no-store'});
  const body:unknown=await response.json().catch((error:unknown)=>{
    if(signal?.aborted)throw error;
    return null;
  });
  if(!response.ok){
    const failure=z.object({error:z.string().min(1)}).safeParse(body);
    throw new Error(failure.success?failure.data.error:'Не удалось загрузить просмотрщик. Повторите попытку.');
  }
  const result=documentSchema.safeParse(body);
  if(!result.success)throw new Error('Сервер вернул неполные данные просмотрщика. Повторите загрузку.');
  return result.data;
}

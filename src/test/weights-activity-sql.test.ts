// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, afterAll, it, expect } from 'vitest';
import { validCorrection, validWeighing } from '@/lib/weighing';
import type { ActivityOverview } from '@/lib/admin-activity';
const db = new PGlite();
const company='11111111-1111-4111-8111-111111111111';
const admin='22222222-2222-4222-8222-222222222222';
const other='33333333-3333-4333-8333-333333333333';
async function login(id: string) { await db.query("select set_config('test.uid',$1,false)",[id]); }
async function fixture(note='',status='planned') {
 const t=(await db.query<{id:string}>('insert into tours(company_id,status) values ($1,$2) returning id',[company,status])).rows[0]?.id;
 const d=(await db.query<{id:string}>("insert into declarations(tour_id,user_id,status,estimated_kg,collected_kg,price_per_kg,note) values ($1,$2,'collected',15,15,$3,$4) returning id",[t,other,note ? 0 : 100,note])).rows[0]?.id;
 return {t,d};
}
async function correct(id: string|undefined,kg=12,price=100,old=15,oldPrice=100,reason='Erreur de saisie',request?:string) {
 return db.query('select correct_stop_weight(coalesce($1::uuid,gen_random_uuid()),$2,$3,$4,$5,$6,$7)',[request ?? null,id,kg,price,old,oldPrice,reason]);
}
beforeAll(async () => {
 await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create table user_roles(user_id uuid,role text); create table account_states(id uuid,active boolean);
 create function has_role(id uuid,wanted text) returns boolean language sql as $$select exists(select 1 from user_roles where user_id=id and role=wanted)$$;
 create function account_is_active(id uuid) returns boolean language sql as $$select coalesce((select active from account_states where account_states.id=$1),true)$$;
 create table tours(id uuid primary key default gen_random_uuid(),company_id uuid,status text);
 create table declarations(id uuid primary key default gen_random_uuid(),tour_id uuid,user_id uuid,status text,estimated_kg numeric,collected_kg numeric,price_per_kg numeric,note text,created_at timestamptz default now());
 grant usage on schema public,auth to authenticated,anon;
 grant select on declarations,user_roles,account_states to authenticated;
 insert into user_roles values ('${company}','company'),('${other}','company'),('${admin}','admin');`);
 for (const file of ['weight-correction.sql','admin-activity-overview.sql']) { const sql=readFileSync(new URL(`../../db/${file}`,import.meta.url),'utf8'); await db.exec(sql); await db.exec(sql); }
},30000);
afterAll(async () => db.close());
it('conserve 15 kg estimés, rectifie à 12 kg et calcule 1200 F avec un audit', async () => {
 const {d}=await fixture(); await login(company); await correct(d);
 const row=(await db.query<{estimated_kg:string;collected_kg:string}>('select * from declarations where id=$1',[d])).rows[0];
 expect(Number(row?.estimated_kg)).toBe(15); expect(Number(row?.collected_kg)).toBe(12);
 const audit=(await db.query<{old_kg:string;new_kg:string;new_price:string}>('select * from weight_corrections where declaration_id=$1',[d])).rows[0];
 expect(Number(audit?.old_kg)).toBe(15); expect(Number(audit?.new_kg)*Number(audit?.new_price)).toBe(1200);
});
it('refuse une autre entreprise et une tournée clôturée',async () => {
 const a=await fixture(); await login(other); await expect(correct(a.d)).rejects.toThrow('inaccessible');
 const b=await fixture('','done'); await login(company); await expect(correct(b.d)).rejects.toThrow('en cours');
});
it('refuse une valeur obsolète et préserve les dons',async () => {
 const a=await fixture(); await login(company); await expect(correct(a.d,12,100,16)).rejects.toThrow('Actualisez');
 const b=await fixture('[DON]'); await expect(correct(b.d,12,100,15,0)).rejects.toThrow('sans paiement'); await correct(b.d,12,0,15,0);
});
it('répète une demande sans doubler l’audit même après clôture',async () => {
 const a=await fixture(); await login(company); const request='44444444-4444-4444-8444-444444444444';
 await correct(a.d,12,100,15,100,'Erreur de saisie',request); await db.query("update tours set status='done' where id=$1",[a.t]);
 await correct(a.d,12,100,15,100,'Erreur de saisie',request);
 expect((await db.query<{n:number}>('select count(*)::integer as n from weight_corrections where request_id=$1',[request])).rows[0]?.n).toBe(1);
});
it('refuse poids, prix et motif invalides côté serveur',async () => {
 const {d}=await fixture(); await login(company);
 for (const [kg,price,reason] of [[0,100,'erreur'],[12,-1,'erreur'],[12,100,'']] as const) await expect(correct(d,kg,price,15,100,reason)).rejects.toThrow('invalide');
});
it('borne le bilan, exclut anciennes déclarations et paiements des dons, et protège l’accès',async () => {
 await db.exec('delete from weight_corrections; delete from declarations;');
 await db.exec("insert into declarations(status,collected_kg,price_per_kg,note,created_at) values ('collected',12,100,'',now()),('collected',5,999,'[DON]',now()),('pending',null,null,'',now()),('collected',100,100,'',now()-interval '100 days');");
 await login(admin);
 const data=(await db.query<{data:ActivityOverview}>('select admin_activity_overview(7) as data')).rows[0]?.data;
 expect(data?.declarations).toBe(3); expect(data?.collected).toBe(2); expect(data?.pending).toBe(1); expect(data?.donations).toBe(1); expect(data?.kilograms).toBe(17); expect(data?.paid).toBe(1200); expect(data?.daily).toHaveLength(7);
 for(const period of [0,8,365]) await expect(db.query('select admin_activity_overview($1)',[period])).rejects.toThrow('Période invalide');
 await login(company); await expect(db.query('select admin_activity_overview(7)')).rejects.toThrow('réservé');
 await login(admin); await db.query('insert into account_states values ($1,false)',[admin]); await expect(db.query('select admin_activity_overview(7)')).rejects.toThrow('actif');
});
it('valide les champs de pesée et impose un motif de correction',() => {
 expect(validWeighing('12','100')).toBe(true); expect(validWeighing('0','100')).toBe(false); expect(validWeighing('Infinity','100')).toBe(false); expect(validWeighing('12','-1')).toBe(false);
 expect(validCorrection('12','100','Erreur')).toBe(true); expect(validCorrection('12','100','')).toBe(false); expect(validCorrection('12','0','a'.repeat(301))).toBe(false);
});

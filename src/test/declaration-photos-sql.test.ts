// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
const db = new PGlite();
const user = '11111111-1111-4111-8111-111111111111';
const company = '22222222-2222-4222-8222-222222222222';
const other = '33333333-3333-4333-8333-333333333333';
const did = '44444444-4444-4444-8444-444444444444';
const path = `${user}/${did}.jpg`;
const row = { id: did,user_id:user,material_id:'pet',estimated_kg:10,quartier:'Tomdè',city:'Kara',address:'privé',note:'[DON]',target_company_id:company };
async function login(id: string) { await db.query("select set_config('test.uid',$1,false)",[id]); }
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create table profiles(id uuid primary key);
    create table companies(id uuid primary key,name text);
    create table user_roles(user_id uuid,role text);
    create function has_role(_user_id uuid,_role text) returns boolean language sql security definer as $$select exists(select 1 from user_roles where user_id=_user_id and role=_role)$$;
    create table tours(id uuid primary key,company_id uuid);
    create table declarations(id uuid primary key,user_id uuid,material_id text,estimated_kg numeric,quartier text,city text,address text,note text,status text default 'pending',tour_id uuid,created_at timestamptz default now());
    alter table declarations enable row level security;
    grant select on declarations,tours to authenticated;
    create policy legacy_read on declarations for select to authenticated using(true);
    create table storage.objects(bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant select,insert,update,delete on storage.objects to authenticated;
    grant usage on schema public,auth,storage to authenticated;
    create policy legacy_storage on storage.objects for all to authenticated using(true) with check(true);
    create function open_declarations() returns table(id uuid,material_id text,estimated_kg numeric,quartier text,city text,created_at timestamptz) language sql as $$select id,material_id,estimated_kg,quartier,city,created_at from declarations$$;
    insert into profiles values('${user}'),('${company}'),('${other}');
    insert into companies values('${company}','Entreprise fidèle'),('${other}','Autre entreprise');
    insert into user_roles values('${user}','household'),('${company}','company'),('${other}','company');
    insert into tours values('${other}','${other}');
  `);
  const sql = readFileSync(new URL('../../db/declaration-photos.sql',import.meta.url),'utf8');
  await db.exec(sql); await db.exec(sql);
},30000);
afterAll(async () => { await db.close(); });
describe.sequential('photo et fidélité SQL', () => {
  it('exige une vraie photo avant insertion', async () => {
    await login(user);
    await expect(db.query('select create_photo_declaration($1,$2)',[row,path])).rejects.toThrow('Photo non téléversée');
    await expect(db.query('select create_photo_declaration($1,$2)',[row,null])).rejects.toThrow('Photo obligatoire');
    await db.query('insert into storage.objects values ($1,$2)',['declaration-photos',path]);
    await db.query('select create_photo_declaration($1,$2)',[row,path]);
  });
  it('ne double pas une demande après réponse perdue et préserve le don', async () => {
    await login(user); await db.query('select create_photo_declaration($1,$2)',[row,path]);
    const result = await db.query<{ note: string }>('select note from declarations');
    expect(result.rows).toEqual([{note:'[DON]'}]);
  });
  it('réserve les deux RPC et la photo à la bonne entreprise', async () => {
    await login(other);
    expect((await db.query('select * from open_declarations()')).rows).toHaveLength(0);
    expect((await db.query('select * from open_declarations_v2()')).rows).toHaveLength(0);
    expect((await db.query<{ allowed: boolean }>('select photo_can_read($1) as allowed',[path])).rows[0]?.allowed).toBe(false);
    await login(company);
    expect((await db.query('select * from open_declarations()')).rows).toHaveLength(1);
    expect((await db.query<{ targeted: boolean }>('select * from open_declarations_v2()')).rows[0]?.targeted).toBe(true);
  });
  it('interdit le contournement par affectation directe et modification du choix', async () => {
    await expect(db.query('update declarations set tour_id=$1 where id=$2',[other,did])).rejects.toThrow('autre entreprise');
    await expect(db.query('update declarations set target_company_id=null where id=$1',[did])).rejects.toThrow('après envoi');
  });
  it('isole la lecture directe malgré une politique historique permissive', async () => {
    await login(other); await db.exec('set role authenticated');
    try {
      expect((await db.query('select * from declarations')).rows).toHaveLength(0);
      expect((await db.query('select * from storage.objects')).rows).toHaveLength(0);
    } finally { await db.exec('reset role'); }
  });
  it('empêche le remplacement et la suppression d’une photo liée', async () => {
    await login(user); await db.exec('set role authenticated');
    try {
      expect((await db.query('update storage.objects set name=name returning name')).rows).toHaveLength(0);
      expect((await db.query('delete from storage.objects returning name')).rows).toHaveLength(0);
    } finally { await db.exec('reset role'); }
  });
  it('laisse une déclaration non ciblée aux deux entreprises', async () => {
    const id='55555555-5555-4555-8555-555555555555'; const file=`${user}/${id}.jpg`;
    await login(user); await db.query('insert into storage.objects values ($1,$2)',['declaration-photos',file]);
    await db.query('select create_photo_declaration($1,$2)',[{...row,id,target_company_id:null},file]);
    await login(other); expect((await db.query('select * from open_declarations()')).rows).toHaveLength(1);
    await login(company); expect((await db.query('select * from open_declarations()')).rows).toHaveLength(2);
  });
});

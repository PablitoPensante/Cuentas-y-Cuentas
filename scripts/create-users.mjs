import { createClient } from "@supabase/supabase-js";

const required = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NANCY_PASSWORD",
  "PABLO_PASSWORD",
];
const missing = required.filter((name) => !process.env[name]);
if (missing.length)
  throw new Error(`Faltan variables de entorno: ${missing.join(", ")}`);

const admin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: { autoRefreshToken: false, persistSession: false },
  },
);

const users = [
  {
    email: "nancyecastellanosr@gmail.com",
    password: process.env.NANCY_PASSWORD,
    displayName: "Nancy",
    role: "member",
  },
  {
    email: "pablitopensante@gmail.com",
    password: process.env.PABLO_PASSWORD,
    displayName: "Pablo",
    role: "owner",
  },
];

async function findUser(email) {
  const { data, error } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (error) throw error;
  return data.users.find(
    (user) => user.email?.toLowerCase() === email.toLowerCase(),
  );
}

async function ensureUser(definition) {
  let user = await findUser(definition.email);
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email: definition.email,
      password: definition.password,
      email_confirm: true,
      user_metadata: { display_name: definition.displayName },
      app_metadata: { role: definition.role },
    });
    if (error) throw error;
    user = data.user;
  } else {
    const { data, error } = await admin.auth.admin.updateUserById(user.id, {
      password: definition.password,
      user_metadata: {
        ...user.user_metadata,
        display_name: definition.displayName,
      },
      app_metadata: { ...user.app_metadata, role: definition.role },
    });
    if (error) throw error;
    user = data.user;
  }
  const { error: profileError } = await admin.from("profiles").upsert({
    id: user.id,
    email: definition.email,
    display_name: definition.displayName,
    role: definition.role,
  });
  if (profileError) throw profileError;
  return user;
}

const created = [];
for (const definition of users)
  created.push({ definition, user: await ensureUser(definition) });

const pablo = created.find((item) => item.definition.role === "owner").user;
const { count, error: countError } = await admin
  .from("accounts")
  .select("*", { count: "exact", head: true })
  .eq("user_id", pablo.id);
if (countError) throw countError;
if (count === 0) {
  const { error } = await admin.from("accounts").insert([
    {
      user_id: pablo.id,
      name: "Nequi",
      kind: "bank",
      opening_balance: 158000,
      color: "#9b59d0",
      icon: "wallet",
    },
    {
      user_id: pablo.id,
      name: "Efectivo",
      kind: "cash",
      opening_balance: 170000,
      color: "#d99b35",
      icon: "wallet",
    },
    {
      user_id: pablo.id,
      name: "Davivienda",
      kind: "bank",
      opening_balance: 173,
      color: "#25b17b",
      icon: "wallet",
    },
    {
      user_id: pablo.id,
      name: "Daviplata",
      kind: "bank",
      opening_balance: 0,
      color: "#e65f68",
      icon: "wallet",
    },
  ]);
  if (error) throw error;
}

const { count: goalCount, error: goalCountError } = await admin
  .from("financial_goals")
  .select("*", { count: "exact", head: true })
  .eq("user_id", pablo.id);
if (goalCountError) throw goalCountError;
if (goalCount === 0) {
  const { error } = await admin.from("financial_goals").insert([
    {
      user_id: pablo.id,
      name: "Carro",
      kind: "installment",
      target_amount: 35000000,
      planned_amount: 800000,
      color: "#53dca0",
    },
    {
      user_id: pablo.id,
      name: "Consola",
      kind: "savings",
      target_amount: 3000000,
      planned_amount: 300000,
      color: "#8d7cf4",
    },
  ]);
  if (error) throw error;
}

console.log(
  "Usuarios preparados:",
  created.map((item) => ({
    email: item.definition.email,
    role: item.definition.role,
    id: item.user.id,
  })),
);

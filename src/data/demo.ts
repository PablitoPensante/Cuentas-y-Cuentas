import type { Account, Category, Transaction } from '../types/finance'
export const demoAccounts: Account[] = [
  { id:'demo-nequi', name:'Nequi', kind:'bank', opening_balance:158000, color:'#9b59d0', icon:'wallet', is_active:true },
  { id:'demo-efectivo', name:'Efectivo', kind:'cash', opening_balance:170000, color:'#d99b35', icon:'wallet', is_active:true },
  { id:'demo-davivienda', name:'Davivienda', kind:'bank', opening_balance:173, color:'#25b17b', icon:'wallet', is_active:true },
  { id:'demo-daviplata', name:'Daviplata', kind:'bank', opening_balance:0, color:'#e65f68', icon:'wallet', is_active:true },
]
export const demoCategories: Category[] = [
  { id:'cat-sueldo', name:'Sueldo', kind:'income', color:'#15966b', icon:'income' },
  { id:'cat-otros-ingresos', name:'Otros ingresos', kind:'income', color:'#5e8eca', icon:'income' },
  { id:'cat-comida', name:'Comida', kind:'expense', color:'#e09b57', icon:'expense' },
  { id:'cat-transporte', name:'Transporte', kind:'expense', color:'#5889c7', icon:'expense' },
  { id:'cat-peludos', name:'Peludos', kind:'expense', color:'#9b70c3', icon:'paw' },
  { id:'cat-carro', name:'Carro', kind:'expense', color:'#4f9d88', icon:'expense' },
  { id:'cat-personal', name:'Personal', kind:'expense', color:'#d66f77', icon:'expense' },
]
export const demoTransactions: Transaction[] = []

// Every backend endpoint in one place, grouped by screen. Pages import from here, so a
// URL change is a one-line edit. All functions return the JSON body (see client.js).
import { api } from './client.js';

export const authApi = {
  login: (username, password) => api.post('/auth/login', { username, password }),
  me: () => api.get('/auth/me'),
  changePassword: (currentPassword, newPassword) => api.put('/auth/password', { currentPassword, newPassword }),
  users: () => api.get('/users'),
  createUser: (data) => api.post('/users', data),
  updateUser: (id, data) => api.put(`/users/${id}`, data),
};

export const customersApi = {
  list: (params) => api.get('/customers', { params }),
  get: (id) => api.get(`/customers/${id}`),
  create: (data) => api.post('/customers', data),
  update: (id, data) => api.put(`/customers/${id}`, data),
  remove: (id) => api.delete(`/customers/${id}`),
  renew: (id, data) => api.post(`/customers/${id}/renew`, data),
};

export const invoicesApi = {
  create: (data) => api.post('/invoices', data),
  update: (id, data) => api.put(`/invoices/${id}`, data),
  remove: (id) => api.delete(`/invoices/${id}`),
};

export const emiApi = {
  plans: (params) => api.get('/emi/plans', { params }),
  createPlan: (data) => api.post('/emi/plans', data),
  removePlan: (id) => api.delete(`/emi/plans/${id}`),
  updateInstallment: (id, data) => api.put(`/emi/installments/${id}`, data),
  reminders: (days = 7) => api.get('/reminders', { params: { days } }),
};

export const vouchersApi = {
  list: (params) => api.get('/vouchers', { params }),
  get: (id) => api.get(`/vouchers/${id}`),
  categories: () => api.get('/vouchers/categories'),
  create: (data) => api.post('/vouchers', data),
  update: (id, data) => api.put(`/vouchers/${id}`, data),
  remove: (id) => api.delete(`/vouchers/${id}`),
};

export const accountsApi = {
  list: () => api.get('/accounts'),
  create: (data) => api.post('/accounts', data),
  update: (id, data) => api.put(`/accounts/${id}`, data),
  remove: (id) => api.delete(`/accounts/${id}`),
  statement: (id, params) => api.get(`/accounts/${id}/statement`, { params }),
  hisab: (params) => api.get('/hisab', { params }),
};

export const leadsApi = {
  list: (params) => api.get('/leads', { params }),
  get: (id) => api.get(`/leads/${id}`),
  create: (data) => api.post('/leads', data),
  update: (id, data) => api.put(`/leads/${id}`, data),
  remove: (id) => api.delete(`/leads/${id}`),
  addFollowup: (id, data) => api.post(`/leads/${id}/followups`, data),
  removeFollowup: (id, fid) => api.delete(`/leads/${id}/followups/${fid}`),
};

export const reportsApi = {
  dashboard: () => api.get('/dashboard'),
  monthly: (year) => api.get('/reports/monthly', { params: { year } }),
  categories: (year) => api.get('/reports/categories', { params: { year } }),
  outstanding: () => api.get('/reports/outstanding'),
};

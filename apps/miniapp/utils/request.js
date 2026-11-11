const config = require('../config');
let loggingIn = null, refreshing = null;
function key() { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2); }
function raw(path, method, data, headers = {}) { return new Promise((resolve, reject) => wx.request({ url: config.apiBase + path, method, data, header: headers, timeout: 10000, success: r => { if (r.data && r.data.code === 0)
        resolve(r.data.data);
    else
        reject({ status: r.statusCode, message: r.data && r.data.message || '加载失败' }); }, fail: () => reject({ message: '网络不太通，先看看旧的', network: true }) })); }
function login() { if (loggingIn)
    return loggingIn; loggingIn = (async () => { const code = config.local ? 'local:' + (wx.getStorageSync('localAccount') || config.localAccount) : await new Promise((resolve, reject) => wx.login({ success: r => resolve(r.code), fail: reject })); let installId=wx.getStorageSync('installId');if(!installId){installId=key();wx.setStorageSync('installId',installId);} const r = await raw('/auth/login', 'POST', { code, installId }); wx.setStorageSync('token', r.token); wx.setStorageSync('refreshToken', r.refreshToken); return r; })().finally(() => loggingIn = null); return loggingIn; }
async function refresh() { if (refreshing)
    return refreshing; refreshing = (async () => { try {
    const r = await raw('/auth/refresh', 'POST', { refreshToken: wx.getStorageSync('refreshToken') });
    wx.setStorageSync('token', r.token);
    wx.setStorageSync('refreshToken', r.refreshToken);
}
catch {
    await login();
} })().finally(() => refreshing = null); return refreshing; }
async function request(path, method = 'GET', data = {}, idempotency) { if (getApp().globalData.offline) {
    if (method === 'GET') {
        const cached = wx.getStorageSync('cache:' + path);
        if (cached)
            return cached;
    }
    throw { message: '网络不太通，先看看旧的' };
} if (!wx.getStorageSync('token'))
    await login(); const headers = { 'Authorization': 'Bearer ' + wx.getStorageSync('token') }; if (method !== 'GET')
    headers['Idempotency-Key'] = idempotency || key(); let result; try {
    result = await raw(path, method, data, headers);
}
catch (e) {
    if (e.status === 401) {
        await refresh();
        headers.Authorization = 'Bearer ' + wx.getStorageSync('token');
        result = await raw(path, method, data, headers);
    }
    else if (e.network && method === 'GET') {
        result = await raw(path, method, data, headers);
    }
    else
        throw e;
} if (method === 'GET')
    wx.setStorageSync('cache:' + path, result);
else
    wx.getStorageInfoSync().keys.filter(k => k.startsWith('cache:')).forEach(k => wx.removeStorageSync(k)); return result; }
function clear() { const keys = wx.getStorageInfoSync().keys; keys.filter(k => k.startsWith('cache:') || ['token', 'refreshToken'].includes(k)).forEach(k => wx.removeStorageSync(k)); getApp().globalData.result = null; }
module.exports = { request, key, login, raw, clear };

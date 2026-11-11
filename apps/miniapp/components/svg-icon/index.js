const icons = require('../../utils/icons');
Component({ properties: { name: { type: String, value: 'home' }, color: { type: String, value: '#25242B' }, size: { type: Number, value: 24 } }, data: { src: '' }, observers: { 'name,color': function (name, color) { const path = icons[name]; if (!path)
            return; const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${/^#[0-9a-fA-F]{6}$/.test(color) ? color : '#25242B'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`; const bytes = new Uint8Array(svg.length); for (let i = 0; i < svg.length; i++)
            bytes[i] = svg.charCodeAt(i); this.setData({ src: 'data:image/svg+xml;base64,' + wx.arrayBufferToBase64(bytes.buffer) }); } } });

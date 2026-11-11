const themes = { light: { paper: '#F7F8FA', front: '#000000' }, dark: { paper: '#1C1C24', front: '#ffffff' } };
function apply(theme) { const t = themes[theme] || themes.light; wx.setNavigationBarColor({ frontColor: t.front, backgroundColor: t.paper }); wx.setBackgroundColor({ backgroundColor: t.paper, backgroundColorTop: t.paper, backgroundColorBottom: t.paper }); }
module.exports = { apply };

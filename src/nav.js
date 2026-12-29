export const go = (p) => { location.hash = '#' + p }
let show = () => {}
export const onToast = (f) => { show = f }
export const toast = (t) => show(t)

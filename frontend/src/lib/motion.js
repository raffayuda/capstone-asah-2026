/**
 * Varian animasi bersama untuk halaman publik.
 *
 * Dipisahkan dari komponen agar berkas komponen tetap bisa memakai Fast
 * Refresh (berkas yang mengekspor konstanta tidak bisa di-refresh sebagian).
 */

export const easeOut = [0.22, 0.8, 0.2, 1]

export const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, ease: easeOut },
  },
}

export const stagger = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08, delayChildren: 0.04 } },
}

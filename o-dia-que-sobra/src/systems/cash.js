// CashSystem: the till. The drawer holds notes and coins by value; what a customer pays goes in,
// what the player hands back as change comes out of it. At the start of the night the player opens it
// (the float is counted); at closing the register counts the drawer and the player checks it, setting aside what is not money (a torn note,
// an old coin: `suspects`). The report is float + everything the register rang up; the drawer is what is really in it, so a wrong change or a
// torn note taken in show up as a divergence, and a piece that is not money left in the count is a miscount.
export const DENOMS = [10000, 5000, 2000, 1000, 500, 200, 100, 50, 25, 10, 5, 1];   // cents, largest first
export const NOTES = [200, 500, 1000, 2000, 5000, 10000];
export const COINS = [1, 5, 10, 25, 50, 100];

export function createCash(bus, { items }) {
  const stock = {};
  let float = 0, sales = 0, opened = false, torn = 0, closed = false, tornList = [], tornLabels = [];
  const sum = (s) => DENOMS.reduce((a, d) => a + d * (s[d] || 0), 0);
  function reset() {
    for (const d of DENOMS) stock[d] = Number(items.fundo[d] || 0);
    float = sum(stock); sales = 0; opened = false; torn = 0; closed = false; tornList = []; tornLabels = [];
  }
  reset();
  return {
    stock, reset, DENOMS,
    get opened() { return opened; }, get closed() { return closed; },
    get float() { return float; }, get sales() { return sales; }, get torn() { return torn; },
    open() { opened = true; bus.emit('cash:open', float); },
    /** A customer's payment goes into the drawer. torn: a note that cannot be banked (label: what it is, for the closing). */
    receive(bill, isTorn = false, label = 'Nota rasgada') {
      stock[bill] = (stock[bill] || 0) + 1;
      if (isTorn) { torn += bill; tornList.push(bill); tornLabels.push(label); }
    },
    /** The pieces in the drawer that are not money, for the closing's check: [{ value, label }]. */
    suspects: () => tornList.map((value, i) => ({ value, label: tornLabels[i] || 'Nota rasgada' })),
    /**
     * The payment of a customer who does not exist is not money: the notes it handed over leave the drawer after the change was given (so the player cannot see it
     * coming) and nothing takes their place. The register still rang the sale up, so at close the drawer is short of the report.
     */
    vanish(bills) { for (const b of bills) if ((stock[b] || 0) > 0) stock[b]--; },
    /** pieces: values handed back as change. The ones the drawer does not have are refused before this is called. */
    give(pieces) { for (const v of pieces) stock[v] = Math.max(0, (stock[v] || 0) - 1); },
    ring(cents) { sales += Math.round(cents); },
    have: (d) => stock[d] || 0,
    /** Real value of the drawer (a torn note is not money). */
    real: () => sum(stock) - torn,
    expected: () => float + sales,
    report() { return { fundo: float, vendas: sales, esperado: float + sales }; },
    /** Closes the till. declared: the cents the player closed with (the drawer less what they set aside); anything else than the real drawer is a miscount. */
    close(declared) {
      closed = true;
      const real = sum(stock) - torn, expected = float + sales;
      return { declared, real, expected, divergence: Math.abs(real - expected), miscount: declared !== real, drawerGap: real - expected, torn };
    },
    snapshot() { return { ...stock }; },
    /** The whole till, for "save now" (systems/snapshot.js). */
    state() { return { stock: { ...stock }, float, sales, opened, torn, closed, tornList: [...tornList], tornLabels: [...tornLabels] }; },
    restore(s) {
      for (const d of DENOMS) stock[d] = Math.max(0, Math.floor(Number(s.stock?.[d]) || 0));
      float = Number(s.float) || 0; sales = Number(s.sales) || 0; opened = Boolean(s.opened); torn = Number(s.torn) || 0; closed = Boolean(s.closed);
      tornList = Array.isArray(s.tornList) ? s.tornList.map(Number) : [];
      tornLabels = Array.isArray(s.tornLabels) ? s.tornLabels.map(String) : tornList.map(() => 'Nota rasgada');
    },
    sum,
  };
}

// A realistic Hyderabad restaurant bill whose maths adds up to the paisa.
// Used by the unit tests and the database check script now, and by the
// "Try with Sample Receipt" button in Stage 2.
//
//   Items                     2,247.00
//   Discount (HAPPY100)        −100.00
//   Service charge 5%           107.35   (5% of 2,147.00)
//   CGST 2.5%                    56.36   (2.5% of 2,254.35, rounded)
//   SGST 2.5%                    56.36
//   Round off                    −0.07
//   GRAND TOTAL               2,367.00

import type { ParsedReceipt } from "./receipt-schema";

export const SAMPLE_RECEIPT: ParsedReceipt = {
  merchantName: "Spice Route Kitchen",
  items: [
    { name: "Chicken Dum Biryani", quantity: 2, unitPricePaise: 34900, totalPricePaise: 69800 },
    { name: "Paneer Butter Masala", quantity: 1, unitPricePaise: 28900, totalPricePaise: 28900 },
    { name: "Butter Naan", quantity: 4, unitPricePaise: 5900, totalPricePaise: 23600 },
    { name: "Mutton Seekh Kebab", quantity: 1, unitPricePaise: 42900, totalPricePaise: 42900 },
    { name: "Fresh Lime Soda", quantity: 3, unitPricePaise: 9900, totalPricePaise: 29700 },
    { name: "Double Ka Meetha", quantity: 2, unitPricePaise: 14900, totalPricePaise: 29800 },
  ],
  subtotalPaise: 224700,
  cgstPaise: 5636,
  sgstPaise: 5636,
  otherTaxPaise: 0,
  serviceChargePaise: 10735,
  discountPaise: 10000,
  roundOffPaise: -7,
  grandTotalPaise: 236700,
};
"use strict";

const SeraQuickRows = (() => {
  const date = String.raw`(?:day after tomorrow|tomorrow|today|yesterday|(?:next\s+)?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]+\s+\d{4})`;
  const time = String.raw`(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)|morning|afternoon|evening)`;
  const numberWords = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
    "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const tens = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  const scales = {hundred: 100, thousand: 1000, lakh: 100000};
  const words = [...numberWords, ...tens, ...Object.keys(scales)].sort((a, b) => b.length - a.length).join("|");
  const amount = "(?:\\d+(?:,\\d+)*(?:\\.\\d+)?|(?:" + words + ")(?:(?:[-\\s]+|\\s+and\\s+)(?:" + words + "))*)";
  const rupees = "(?:₹\\s*|(?:rs\\.?|inr)\\s+)?";
  const paid = new RegExp("\\bpaid\\s+" + rupees + "(" + amount + ")", "i");
  const guestCount = new RegExp("\\b(" + amount + ")\\s+(?:guests?|people)\\b", "i");
  const quantity = new RegExp("\\b(?:got|received|added|bought|stocked|restocked)\\s+(" + amount + ")\\b", "i");
  const cost = new RegExp("(?:\\bat\\s+|\\bcost\\s+)" + rupees + "(" + amount + ")\\s*(?:rupees?\\s+)?(?:each|per\\s+(?:unit|pack))\\b", "i");
  const advance = new RegExp(
    "\\badvance(?:\\s+of|\\s+paid)?[:\\s]+" + rupees + "(" + amount + ")|" + rupees + "(" +
      amount + ")\\s*(?:rupees?\\s+)?(?:(?:as|in)\\s+)?advance\\b", "i",
  );
  const datePattern = new RegExp("\\b(" + date + ")\\b", "i");
  const timePattern = new RegExp("\\b(" + time + ")\\b", "i");
  const untilDate = "(?=\\s+(?:" + date + "|" + time + "|with|and|paid)\\b|[,;.!?]|$)";
  const receivedItem = new RegExp(
    "\\b(?:got|received|added|bought|stocked|restocked)\\s+" + amount + "\\s+" +
      "(?:(?:units?|pieces?|packs?|boxes?|bottles?)\\s+(?:of\\s+)?)?([^,;.!?]+?)" +
      "(?=\\s+(?:from|at|batch|expires?|with)\\b|[,;.!?]|$)", "i",
  );
  const nameBefore = verb => new RegExp("(?:^|[;,])\\s*([\\p{L}][\\p{L}.' -]{0,59}?)\\s+(?:" + verb + ")\\b", "iu");
  const examples = {
    orders: "Priya ordered a blue blouse, due Friday, and paid 800 rupees.",
    appointments: "Anjali booked a facial for Friday at 4 pm and paid ₹600.",
    stock: "Received 24 units of cotton thread from Rama Traders at ₹65 each.",
    inventory: "Received 30 packs of ORS, batch ORS24, expires 12 December 2026.",
    bookings: "Book a vegetarian dinner for 80 guests in Kukatpally tomorrow evening with ₹5,000 advance.",
  };

  function number(raw) {
    if (!raw) return null;
    if (/^\d/.test(raw)) return raw;
    let total = 0;
    let part = 0;
    for (const word of raw.toLowerCase().split(/[\s-]+/)) {
      if (word === "and") continue;
      if (word === "hundred") {
        part = Math.max(1, part) * 100;
      } else if (Object.hasOwn(scales, word)) {
        total += Math.max(1, part) * scales[word];
        part = 0;
      } else if (numberWords.includes(word)) {
        part += numberWords.indexOf(word);
      } else if (tens.includes(word)) {
        part += (tens.indexOf(word) + 2) * 10;
      }
    }
    return String(total + part);
  }

  function family(plan) {
    const headings = new Set(plan.columns.map(column => column.name.toLowerCase()));
    const types = {
      orders: ["customer", "garment", "due date"],
      appointments: ["client", "service", "appointment date"],
      stock: ["product", "sku", "quantity"],
      inventory: ["product", "batch", "expiry date"],
      bookings: ["guest count", "location", "booking date"],
    };
    return Object.keys(types).find(type => types[type].every(heading => headings.has(heading)));
  }

  const capture = (text, pattern) => text.match(pattern)?.[1]?.trim();

  function read(plan, text) {
    switch (family(plan)) {
      case "orders": {
        const due = new RegExp("\\b(?:due|deliver(?:y)?(?:\\s+on)?)\\s+(" + date + ")\\b", "i");
        return {
          customer: capture(text, nameBefore("ordered|requested")),
          garment: capture(text, /\b(?:ordered|requested)\s+(?:an?\s+)?([^,;.!?]+?)(?=\s+(?:due|for|and\s+paid)\b|[,;.!?]|$)/i),
          "due date": capture(text, due),
          "amount paid": number(capture(text, paid)),
        };
      }
      case "appointments": {
        const service = new RegExp("\\b(?:booked|scheduled)\\s+(?:an?\\s+)?([^,;.!?]+?)" +
          "(?=\\s+(?:for|on|at|and\\s+paid|" + date + ")\\b|[,;.!?]|$)", "i");
        return {
          client: capture(text, nameBefore("booked|scheduled")),
          service: capture(text, service),
          "appointment date": capture(text, datePattern),
          time: capture(text, timePattern),
          "amount paid": number(capture(text, paid)),
        };
      }
      case "stock":
      case "inventory": {
        const expiry = new RegExp("\\b(?:expires?|expiry(?:\\s+date)?)[\\s:]+(" + date + ")\\b", "i");
        return {
          product: capture(text, receivedItem),
          quantity: number(capture(text, quantity)),
          supplier: capture(text, /\bfrom\s+([^,;.!?]+?)(?=\s+(?:at|batch|on|with)\b|[,;.!?]|$)/i),
          "unit cost": number(capture(text, cost)),
          batch: capture(text, /\bbatch\s+(?:(?:no\.?|number)\s+)?([\p{L}\d_-]+)/iu),
          sku: capture(text, /\bsku\s+([\p{L}\d_-]+)/iu),
          "stock date": capture(text, datePattern),
          "expiry date": capture(text, expiry),
        };
      }
      case "bookings": {
        const deposit = text.match(advance);
        const venue = new RegExp("\\b(?:in|at)\\s+(?!\\d)([^,;.!?]+?)" + untilDate, "i");
        return {
          "booking date": capture(text, datePattern),
          time: capture(text, timePattern),
          location: capture(text, venue),
          "guest count": number(capture(text, guestCount)),
          menu: capture(text, /\bbook\s+(?:an?\s+)?([^,;.!?]+?)(?=\s+(?:for|in|at|with)\b|[,;.!?]|$)/i),
          "advance paid": number(deposit?.[1] || deposit?.[2]),
        };
      }
      default:
        return {};
    }
  }

  return {read, example: plan => examples[family(plan)]};
})();

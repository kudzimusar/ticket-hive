/**
 * Deterministic generator for the submissions-battery test workbooks.
 * Run: bun mini-services/engine-core/scripts/gen-battery-spreadsheets.ts
 * Commits tests/fixtures/spreadsheet-bad.xlsx + spreadsheet-good.xlsx
 * (synthetic data — fixture.example domains only, no real organizer
 * information).
 *
 * bad.xlsx exercises every cross-sheet failure the battery asserts:
 *  - an exact duplicate event (same name + date);
 *  - an Admissions row referencing an unknown event;
 *  - a missing rights_confirmation;
 *  - an event whose venue is not declared in the Venues sheet.
 * good.xlsx is the corrected twin (7 rows, all clean).
 */
import * as XLSX from "xlsx";

const EVENTS_HEADER = [
  "event_name*", "series_name", "start_date*", "start_time", "end_date", "timezone*",
  "city*", "country*", "venue_name*", "category", "genre", "admission_kind",
  "expected_capacity", "organizer_name", "public_url", "evidence_url",
  "artwork_url", "rights_confirmation*", "notes",
];
const ADMISSIONS_HEADER = ["event_name*", "tier_name*", "currency*", "price*", "quantity*", "description"];
const VENUES_HEADER = ["venue_name*", "city*", "country*", "address", "capacity", "website", "notes"];
const ORGS_HEADER = ["organizer_name*", "organizer_kind", "city", "country", "website", "public_email", "public_phone", "source_url"];
const CONTACTS_HEADER = ["organizer_name*", "contact_name*", "email*", "phone", "role", "public_source_url"];

function build(opts: { bad: boolean }): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const events: string[][] = [
    ["Sheet Tour Night One", "Sheet Tour", "2027-05-01", "19:00", "2027-05-01", "Africa/Harare", "Harare", "ZW", "Sheet Hall", "music", "", "paid", "300", "Sheet Promotions", "https://fixture.example/1", "https://fixture.example/e1", "", "yes", ""],
  ];
  if (opts.bad) {
    // exact duplicate identity
    events.push([...events[0]]);
    // missing rights_confirmation + undeclared venue
    events.push(["Sheet Tour Night Two", "Sheet Tour", "2027-05-08", "", "", "Africa/Harare", "Harare", "ZW", "Undeclared Venue", "music", "", "paid", "300", "Sheet Promotions", "", "", "", "", ""]);
  } else {
    events.push(["Sheet Tour Night Two", "Sheet Tour", "2027-05-08", "", "", "Africa/Harare", "Harare", "ZW", "Sheet Hall", "music", "", "paid", "300", "Sheet Promotions", "", "", "", "yes", ""]);
  }
  const admissions: string[][] = [
    ["Sheet Tour Night One", "General", "usd", "25.00", "200", ""],
    ["Sheet Tour Night One", "VIP", "rand", "50.00", "50", ""],
  ];
  if (opts.bad) admissions.push(["Unknown Event Name", "Early", "USD", "10.00", "100", ""]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([EVENTS_HEADER, ...events]), "Events");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([ADMISSIONS_HEADER, ...admissions]), "Admissions");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([VENUES_HEADER, ["Sheet Hall", "Harare", "ZW", "1 Sheet Rd", "300", "https://fixture.example/v", ""]]), "Venues");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([ORGS_HEADER, ["Sheet Promotions", "promoter", "Harare", "ZW", "https://fixture.example", "info@sheet.example", "+263 00 000 0000", "https://fixture.example/c"]]), "Organizations");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([CONTACTS_HEADER, ["Sheet Promotions", "Tariro Sheet", "bookings@sheet.example", "+263 00 000 0001", "bookings", "https://fixture.example/c"]]), "Contacts");
  return wb;
}

const out = (wb: XLSX.WorkBook, name: string) => {
  XLSX.writeFile(wb, `../../tests/fixtures/${name}`);
  console.log(`wrote tests/fixtures/${name}`);
};

out(build({ bad: true }), "spreadsheet-bad.xlsx");
out(build({ bad: false }), "spreadsheet-good.xlsx");

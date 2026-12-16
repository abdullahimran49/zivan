/**
 * Cities and towns of Pakistan offered at checkout, in the address book and in "Deliver to". Any other
 * town or village can still be typed: this is a list of suggestions, never a limit.
 *
 * `MAJOR_CITIES` come first in the list (most orders), then every place A–Z.
 */
export const MAJOR_CITIES = [
  "Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Quetta", "Hyderabad", "Gujranwala", "Sialkot",
] as const;

const PUNJAB = [
  "Ahmadpur Sial", "Ahmedpur East", "Alipur", "Arifwala", "Attock", "Bahawalnagar", "Bahawalpur", "Basirpur", "Bhakkar", "Bhalwal",
  "Bhawana", "Bhera", "Burewala", "Chak Jhumra", "Chakwal", "Chichawatni", "Chiniot", "Chishtian", "Choa Saidan Shah", "Chowk Azam",
  "Chunian", "Darya Khan", "Daska", "Depalpur", "Dera Ghazi Khan", "Dina", "Dinga", "Dunyapur", "Faisalabad", "Fateh Jang", "Fazilpur",
  "Ferozwala", "Fort Abbas", "Gojra", "Gujar Khan", "Gujranwala", "Gujrat", "Hafizabad", "Haroonabad", "Hasilpur", "Hasan Abdal", "Hazro",
  "Hujra Shah Muqeem", "Isa Khel", "Jalalpur Jattan", "Jalalpur Pirwala", "Jampur", "Jaranwala", "Jatoi", "Jauharabad", "Jhang",
  "Jhelum", "Kabirwala", "Kahror Pacca", "Kahuta", "Kalabagh", "Kallar Syedan", "Kamalia", "Kamoke", "Karor Lal Esan", "Kasur",
  "Khanewal", "Khanpur", "Kharian", "Khushab", "Kot Abdul Malik", "Kot Addu", "Kot Momin", "Kot Radha Kishan", "Kot Sultan", "Kunjah",
  "Lahore", "Lalamusa", "Layyah", "Liaquatpur", "Lodhran", "Mailsi", "Malakwal", "Mandi Bahauddin", "Mian Channu", "Mianwali",
  "Minchinabad", "Multan", "Muridke", "Murree", "Muzaffargarh", "Nankana Sahib", "Narowal", "Nowshera Virkan", "Okara", "Pakpattan",
  "Pasrur", "Pattoki", "Phalia", "Pind Dadan Khan", "Pindi Gheb", "Piplan", "Pir Mahal", "Qila Didar Singh", "Rahim Yar Khan",
  "Raiwind", "Rajanpur", "Rawalpindi", "Renala Khurd", "Sadiqabad", "Safdarabad", "Sahiwal", "Sambrial", "Samundri", "Sangla Hill",
  "Sarai Alamgir", "Sargodha", "Shahkot", "Shakargarh", "Sharaqpur", "Sheikhupura", "Shorkot", "Shujabad", "Sialkot", "Sillanwali",
  "Sohawa", "Talagang", "Tandlianwala", "Taunsa", "Taxila", "Toba Tek Singh", "Uch Sharif", "Vehari", "Wah Cantonment", "Wazirabad",
  "Yazman",
];

const SINDH = [
  "Badin", "Dadu", "Daharki", "Digri", "Gambat", "Ghotki", "Hala", "Hyderabad", "Jacobabad", "Jamshoro", "Kandhkot", "Kandiaro",
  "Karachi", "Kashmore", "Khairpur", "Khipro", "Kotri", "Kunri", "Larkana", "Matiari", "Mehar", "Mirpur Khas", "Mirpur Mathelo", "Mithi",
  "Moro", "Naushahro Feroze", "Nawabshah", "Pano Aqil", "Qambar", "Ratodero", "Rohri", "Sakrand", "Sanghar", "Sehwan", "Shahdadkot",
  "Shahdadpur", "Shikarpur", "Sujawal", "Sukkur", "Tando Adam", "Tando Allahyar", "Tando Jam", "Tando Muhammad Khan", "Thatta", "Thul",
  "Umerkot",
];

const KHYBER_PAKHTUNKHWA = [
  "Abbottabad", "Akora Khattak", "Balakot", "Bannu", "Batkhela", "Battagram", "Besham", "Chakdara", "Charsadda", "Chitral", "Daggar",
  "Dera Ismail Khan", "Dir", "Hangu", "Haripur", "Havelian", "Jamrud", "Jehangira", "Kabal", "Karak", "Khar", "Kohat", "Lakki Marwat",
  "Landi Kotal", "Mansehra", "Mardan", "Matta", "Mingora", "Miranshah", "Nowshera", "Pabbi", "Parachinar", "Peshawar", "Risalpur",
  "Saidu Sharif", "Shabqadar", "Swabi", "Swat", "Takht-i-Bahi", "Tank", "Thall", "Timergara", "Topi", "Wana",
];

const BALOCHISTAN = [
  "Barkhan", "Bela", "Chaman", "Dalbandin", "Dera Allah Yar", "Dera Bugti", "Dera Murad Jamali", "Gandava", "Gwadar", "Hub", "Jiwani",
  "Kalat", "Kharan", "Khuzdar", "Kohlu", "Loralai", "Mastung", "Nushki", "Ormara", "Panjgur", "Pasni", "Pishin", "Qila Saifullah",
  "Quetta", "Sibi", "Sui", "Turbat", "Usta Muhammad", "Uthal", "Ziarat", "Zhob",
];

const CAPITAL_AJK_GB = [
  "Islamabad",
  "Bagh", "Bhimber", "Dadyal", "Kotli", "Mirpur", "Muzaffarabad", "Pallandri", "Rawalakot",
  "Aliabad", "Astore", "Chilas", "Gahkuch", "Gilgit", "Hunza", "Khaplu", "Skardu",
];

const az = [...new Set([...PUNJAB, ...SINDH, ...KHYBER_PAKHTUNKHWA, ...BALOCHISTAN, ...CAPITAL_AJK_GB])].sort((a, b) => a.localeCompare(b, "en"));
const majors = new Set<string>(MAJOR_CITIES);

/** Every city, in the order the list shows them: the big cities first, then the rest A–Z. */
export const PK_CITIES: readonly string[] = [...MAJOR_CITIES, ...az.filter((c) => !majors.has(c))];

/**
 * Other names shoppers type for a city: short forms, old names, initials. Keys are written as
 * `cityKey` leaves them (lower case, no dots, single spaces).
 */
export const CITY_ALIASES: Readonly<Record<string, string>> = {
  khi: "Karachi",
  lhr: "Lahore",
  isb: "Islamabad",
  isl: "Islamabad",
  pindi: "Rawalpindi",
  rwp: "Rawalpindi",
  "rawalpindi cantt": "Rawalpindi",
  fsd: "Faisalabad",
  lyallpur: "Faisalabad",
  mux: "Multan",
  psh: "Peshawar",
  pew: "Peshawar",
  hyd: "Hyderabad",
  grw: "Gujranwala",
  skt: "Sialkot",
  "dg khan": "Dera Ghazi Khan",
  "d g khan": "Dera Ghazi Khan",
  "di khan": "Dera Ismail Khan",
  "d i khan": "Dera Ismail Khan",
  ryk: "Rahim Yar Khan",
  "r y khan": "Rahim Yar Khan",
  "tt singh": "Toba Tek Singh",
  "t t singh": "Toba Tek Singh",
  "mandi bahaudin": "Mandi Bahauddin",
  "mb din": "Mandi Bahauddin",
  "m b din": "Mandi Bahauddin",
  wah: "Wah Cantonment",
  "wah cantt": "Wah Cantonment",
  "wah cant": "Wah Cantonment",
  benazirabad: "Nawabshah",
  "shaheed benazirabad": "Nawabshah",
  "mirpurkhas": "Mirpur Khas",
  "mirpur ajk": "Mirpur",
  "mirpur azad kashmir": "Mirpur",
  "takht bhai": "Takht-i-Bahi",
  "takht i bahi": "Takht-i-Bahi",
  "jhoharabad": "Jauharabad",
  "joharabad": "Jauharabad",
  "ahmadpur east": "Ahmedpur East",
  "fortabbas": "Fort Abbas",
  "kamokey": "Kamoke",
  "kamoki": "Kamoke",
  "abbotabad": "Abbottabad",
  "sheikhupra": "Sheikhupura",
  "shekhupura": "Sheikhupura",
  "gujrawala": "Gujranwala",
  "sailkot": "Sialkot",
  "faislabad": "Faisalabad",
  "rawlpindi": "Rawalpindi",
  "islamabd": "Islamabad",
};

// The sample data. Names are how seed.mjs recognises what is already there, so renaming something adds it again.
// Prices are in the currency of the country. Photos are files in app/web/src/dev/photos.
//
// Every category is here, and the eleven main cities of the Customer Portal each have at least one branch.
// Days are counted from the day the script runs: `busy` says how many rooms are left from day `from`, for `nights`
// nights, and packages use `startsInDays` and `endsInDays`.
const wifi = 'FREE_WIFI'
const kitchen = 'KITCHEN'
const washer = 'WASHING_MACHINE'
const pets = 'PETS_ALLOWED'

export const providers = [
  {
    // Lives in Japan: account shard 0. Has branches in both countries.
    email: 'reception@sakurastay.example',
    phone: '+819012345678',
    countryCode: 'JP',
    companyName: 'Sakura Stay Co.',
    address: '2-14-7 Namba, Chuo-ku, Osaka 542-0076',
    category: 'HOTEL',
    countries: {
      JP: {
        packages: [
          { packageName: 'Winter 10%', discountPercentage: 10 },
          { packageName: 'Long stay 15%', discountPercentage: 15 },
          { packageName: 'Autumn 8%', discountPercentage: 8, ended: true },
          { packageName: 'Spring 12%', discountPercentage: 12, startsInDays: 60 },
        ],
        branches: [
          {
            name: 'Osaka Namba',
            cityCode: 'JP-OSA',
            address: '2-14-7 Namba, Chuo-ku',
            rooms: [
              {
                name: 'Deluxe twin',
                roomType: 'SINGLE_TWIN_BED',
                description:
                  'Quiet room on a high floor with two single beds and a view over Namba.',
                listedQuantity: 10,
                maxGuests: 2,
                nightlyPrice: 16000,
                amenities: [wifi, washer],
                package: 'Winter 10%',
                shared: true,
                photos: ['room-1.jpg', 'room-2.jpg'],
                busy: [{ from: 7, nights: 7, left: 2 }],
              },
              {
                name: 'Standard double',
                roomType: 'DOUBLE_BED',
                description: 'Double bed and a small desk, two minutes from the station.',
                listedQuantity: 14,
                maxGuests: 2,
                nightlyPrice: 11500,
                amenities: [wifi],
                shared: true,
                photos: ['room-3.jpg'],
              },
              {
                name: 'Family room with kitchen',
                roomType: 'DOUBLE_BED',
                description:
                  'Two double beds, a kitchen and a washing machine. Small pets are welcome.',
                listedQuantity: 4,
                maxGuests: 4,
                nightlyPrice: 28900,
                amenities: [wifi, kitchen, washer, pets],
                package: 'Long stay 15%',
                photos: ['room-2.jpg'],
              },
              {
                name: 'Bunk room',
                roomType: 'BUNK_BED',
                description: 'Four bunk beds and a shared kitchen.',
                listedQuantity: 6,
                maxGuests: 4,
                nightlyPrice: 3600,
                amenities: [wifi, kitchen],
              },
              {
                name: 'Economy single',
                roomType: 'SINGLE_TWIN_BED',
                description: 'No longer offered.',
                listedQuantity: 6,
                maxGuests: 1,
                nightlyPrice: 6200,
                amenities: [wifi],
                archived: true,
              },
            ],
          },
          {
            name: 'Kyoto Gion',
            cityCode: 'JP-KYO',
            address: '570-8 Gionmachi Minamigawa, Higashiyama-ku',
            rooms: [
              {
                name: 'Japanese-style room',
                roomType: 'SINGLE_TWIN_BED',
                description: 'Tatami room with futons, for up to three guests.',
                listedQuantity: 8,
                maxGuests: 3,
                nightlyPrice: 15800,
                amenities: [wifi],
                shared: true,
              },
              {
                name: 'Garden suite',
                roomType: 'DOUBLE_BED',
                description: 'Suite with a private garden and a kitchen.',
                listedQuantity: 2,
                maxGuests: 3,
                nightlyPrice: 42000,
                amenities: [wifi, kitchen],
                package: 'Winter 10%',
                photos: ['room-3.jpg', 'room-1.jpg'],
                busy: [{ from: 10, nights: 7, left: 0 }],
              },
            ],
          },
        ],
      },
      KR: {
        packages: [{ packageName: 'Winter 10%', discountPercentage: 10 }],
        branches: [
          {
            name: 'Seoul Gangnam',
            cityCode: 'KR-SEL',
            address: '152 Teheran-ro, Gangnam-gu',
            rooms: [
              {
                name: 'Standard double',
                roomType: 'DOUBLE_BED',
                description: 'Double bed, close to Gangnam station.',
                listedQuantity: 12,
                maxGuests: 2,
                nightlyPrice: 103000,
                amenities: [wifi, washer],
                shared: true,
                photos: ['room-1.jpg'],
              },
              {
                name: 'Executive king',
                roomType: 'DOUBLE_BED',
                description: 'King bed and a city view from the upper floors.',
                listedQuantity: 4,
                maxGuests: 2,
                nightlyPrice: 189000,
                amenities: [wifi],
                package: 'Winter 10%',
                photos: ['room-2.jpg'],
              },
            ],
          },
        ],
      },
    },
  },
  {
    // Lives in South Korea: account shard 1.
    email: 'hello@haneulhouse.example',
    phone: '+821023456789',
    countryCode: 'KR',
    companyName: 'Haneul House',
    address: '264 Haeundaehaebyeon-ro, Haeundae-gu, Busan',
    category: 'HOMESTAY',
    countries: {
      KR: {
        packages: [{ packageName: 'Seaside 12%', discountPercentage: 12 }],
        branches: [
          {
            name: 'Busan Haeundae',
            cityCode: 'KR-PUS',
            address: '264 Haeundaehaebyeon-ro, Haeundae-gu',
            rooms: [
              {
                name: 'Ocean view double',
                roomType: 'DOUBLE_BED',
                description: 'Double bed facing the beach.',
                listedQuantity: 3,
                maxGuests: 2,
                nightlyPrice: 128000,
                amenities: [wifi, kitchen],
                package: 'Seaside 12%',
                shared: true,
                photos: ['room-3.jpg'],
                busy: [
                  { from: 5, nights: 3, left: 0 },
                  { from: 12, nights: 5, left: 1 },
                ],
              },
              {
                name: 'Ondol room',
                roomType: 'SINGLE_TWIN_BED',
                description: 'Heated floor with bedding for three, breakfast with the family.',
                listedQuantity: 2,
                maxGuests: 3,
                nightlyPrice: 89000,
                amenities: [wifi, kitchen, washer],
              },
            ],
          },
        ],
      },
    },
  },
  {
    email: 'desk@asakusabunks.example',
    phone: '+819045678902',
    countryCode: 'JP',
    companyName: 'Asakusa Bunks',
    address: '2-7-3 Asakusa, Taito-ku, Tokyo',
    category: 'MOTEL_HOSTEL',
    countries: {
      JP: {
        branches: [
          {
            name: 'Tokyo Asakusa',
            cityCode: 'JP-TYO',
            address: '2-7-3 Asakusa, Taito-ku',
            rooms: [
              {
                name: 'Six-bed dorm',
                roomType: 'BUNK_BED',
                description: 'Three bunk beds with curtains, reading lights and lockers.',
                listedQuantity: 8,
                maxGuests: 6,
                nightlyPrice: 4200,
                amenities: [wifi, kitchen, washer],
                shared: true,
              },
              {
                name: 'Small twin',
                roomType: 'SINGLE_TWIN_BED',
                description: 'Two single beds and a shared bathroom.',
                listedQuantity: 5,
                maxGuests: 2,
                nightlyPrice: 8800,
                amenities: [wifi, washer],
                photos: ['room-2.jpg'],
              },
            ],
          },
          {
            // A second branch in the same city: the Customer Portal must keep the two apart.
            name: 'Tokyo Ueno',
            cityCode: 'JP-TYO',
            address: '6-4-12 Ueno, Taito-ku',
            rooms: [
              {
                name: 'Compact double',
                roomType: 'DOUBLE_BED',
                description: 'Double bed, five minutes from Ueno park.',
                listedQuantity: 4,
                maxGuests: 2,
                nightlyPrice: 9600,
                amenities: [wifi],
              },
              {
                name: 'Discovery double pilot',
                roomType: 'DOUBLE_BED',
                description: 'Double room for the Customer Discovery gallery check.',
                listedQuantity: 1,
                maxGuests: 2,
                nightlyPrice: 9600,
                amenities: [wifi],
                discoveryGallery: true,
              },
            ],
          },
          {
            name: 'Fukuoka Hakata',
            cityCode: 'JP-FUK',
            address: '3-22-8 Hakataekimae, Hakata-ku',
            rooms: [
              {
                name: 'Four-bed dorm',
                roomType: 'BUNK_BED',
                description: 'Two bunk beds, five minutes from Hakata station.',
                listedQuantity: 6,
                maxGuests: 4,
                nightlyPrice: 3900,
                amenities: [wifi, kitchen],
              },
            ],
          },
        ],
      },
    },
  },
  {
    email: 'stay@northwoods.example',
    phone: '+819056789013',
    countryCode: 'JP',
    companyName: 'Northwoods Resorts',
    address: '4-1 Odori Nishi, Chuo-ku, Sapporo',
    category: 'RESORT',
    countries: {
      JP: {
        packages: [{ packageName: 'Snow season 20%', discountPercentage: 20, endsInDays: 60 }],
        branches: [
          {
            name: 'Sapporo Jozankei',
            cityCode: 'JP-SPK',
            address: '3-41 Jozankei Onsen Nishi, Minami-ku',
            rooms: [
              {
                name: 'Hot spring twin',
                roomType: 'SINGLE_TWIN_BED',
                description: 'Two single beds and a private hot spring bath.',
                listedQuantity: 12,
                maxGuests: 2,
                nightlyPrice: 31000,
                amenities: [wifi],
                package: 'Snow season 20%',
                shared: true,
                photos: ['room-2.jpg', 'room-3.jpg'],
                busy: [{ from: 8, nights: 10, left: 3 }],
              },
              {
                name: 'Lodge for four',
                roomType: 'DOUBLE_BED',
                description: 'Two double beds, a kitchen and room for a dog.',
                listedQuantity: 5,
                maxGuests: 4,
                nightlyPrice: 46000,
                amenities: [wifi, kitchen, washer, pets],
                package: 'Snow season 20%',
              },
            ],
          },
          {
            name: 'Nara Deer Park',
            cityCode: 'JP-NRA',
            address: '1096 Takabatakecho',
            rooms: [
              {
                name: 'Garden double',
                roomType: 'DOUBLE_BED',
                description: 'Double bed with a view over the park.',
                listedQuantity: 6,
                maxGuests: 2,
                nightlyPrice: 24500,
                amenities: [wifi],
                photos: ['room-1.jpg'],
              },
            ],
          },
        ],
      },
    },
  },
  {
    email: 'front@hangangstay.example',
    phone: '+821056789014',
    countryCode: 'KR',
    companyName: 'Hangang Stay',
    address: '45 Yanghwa-ro, Mapo-gu, Seoul',
    category: 'HOTEL',
    countries: {
      KR: {
        packages: [{ packageName: 'City break 7%', discountPercentage: 7 }],
        branches: [
          {
            name: 'Seoul Hongdae',
            cityCode: 'KR-SEL',
            address: '45 Yanghwa-ro, Mapo-gu',
            rooms: [
              {
                name: 'City twin',
                roomType: 'SINGLE_TWIN_BED',
                description: 'Two single beds, close to the airport railway.',
                listedQuantity: 15,
                maxGuests: 2,
                nightlyPrice: 92000,
                amenities: [wifi, washer],
                package: 'City break 7%',
                shared: true,
                photos: ['room-2.jpg'],
              },
              {
                name: 'Bunk room for four',
                roomType: 'BUNK_BED',
                description: 'Two bunk beds and a private bathroom.',
                listedQuantity: 4,
                maxGuests: 4,
                nightlyPrice: 78000,
                amenities: [wifi],
              },
            ],
          },
          {
            name: 'Incheon Airport',
            cityCode: 'KR-ICN',
            address: '58 Yeongjonghaeannam-ro, Jung-gu',
            rooms: [
              {
                name: 'Layover double',
                roomType: 'DOUBLE_BED',
                description: 'Double bed and a free shuttle to both terminals.',
                listedQuantity: 20,
                maxGuests: 2,
                nightlyPrice: 84000,
                amenities: [wifi],
                shared: true,
                photos: ['room-3.jpg'],
              },
            ],
          },
          {
            name: 'Daegu Dongseongno',
            cityCode: 'KR-TAE',
            address: '125 Dongseong-ro, Jung-gu',
            rooms: [
              {
                name: 'Standard double',
                roomType: 'DOUBLE_BED',
                description: 'Double bed in the middle of the shopping streets.',
                listedQuantity: 9,
                maxGuests: 2,
                nightlyPrice: 71000,
                amenities: [wifi, washer],
              },
            ],
          },
          {
            name: 'Jeju Aewol',
            cityCode: 'KR-CJU',
            address: '1477 Aewolhaean-ro, Aewol-eup',
            rooms: [
              {
                name: 'Sea view family room',
                roomType: 'DOUBLE_BED',
                description: 'Two double beds and a balcony over the coast road.',
                listedQuantity: 6,
                maxGuests: 4,
                nightlyPrice: 158000,
                amenities: [wifi, kitchen, pets],
                package: 'City break 7%',
                shared: true,
                photos: ['room-1.jpg', 'room-3.jpg'],
              },
            ],
          },
        ],
      },
    },
  },
  {
    // A new provider: signed in for the first time, nothing added yet.
    email: 'welcome@fujihostel.example',
    phone: '+819034567890',
    countryCode: 'JP',
    companyName: 'Fuji Hostel',
    address: '3-9-1 Honcho, Fujiyoshida, Yamanashi',
  },
  {
    // Signed up but never opened the activation link.
    email: 'office@jejuresort.example',
    phone: '+821045678901',
    countryCode: 'KR',
    companyName: 'Jeju Resort',
    address: '72 Jungmungwangwang-ro, Seogwipo',
    activated: false,
  },
]

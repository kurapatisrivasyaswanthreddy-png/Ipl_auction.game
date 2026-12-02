import type { AuctionRoom, Purchase } from '../types/auction';

/** Compact helper: `buys(['virat-kohli', 21], ...)` → Purchase[] */
function buys(...items: [playerId: string, priceCr: number][]): Purchase[] {
  return items.map(([playerId, priceCr]) => ({ playerId, priceCr }));
}

export const DEMO_ROOM_CODE = 'DMJDLB';

/**
 * Mock auction rooms. Later these come from `GET /api/rooms/:code`.
 * Prices are illustrative mock values in crore.
 */
export const MOCK_ROOMS: AuctionRoom[] = [
  {
    code: DEMO_ROOM_CODE,
    name: 'Sunday Mega Auction',
    status: 'completed',
    purseCr: 120,
    maxSquadSize: 25,
    maxOverseas: 8,
    createdAt: '2026-11-22T14:30:00.000Z',
    participants: [
      {
        teamId: 'csk',
        ownerName: 'Yuva',
        purchases: buys(
          ['ms-dhoni', 4], ['ruturaj-gaikwad', 18], ['devon-conway', 6.25], ['rahul-tripathi', 3.4],
          ['shaik-rasheed', 0.3], ['shivam-dube', 12], ['ravindra-jadeja', 18], ['ravichandran-ashwin', 9.75],
          ['rachin-ravindra', 4], ['sam-curran', 2.4], ['vijay-shankar', 1.2], ['deepak-hooda', 1.7],
          ['matheesha-pathirana', 13], ['noor-ahmad', 10], ['khaleel-ahmed', 4.8], ['anshul-kamboj', 3.4],
          ['mukesh-choudhary', 0.3],
        ),
      },
      {
        teamId: 'mi',
        ownerName: 'Arjun',
        purchases: buys(
          ['ryan-rickelton', 1], ['robin-minz', 0.65], ['rohit-sharma', 16.3], ['suryakumar-yadav', 16.35],
          ['tilak-varma', 8], ['hardik-pandya', 16.35], ['will-jacks', 5.25], ['naman-dhir', 5.25],
          ['mitchell-santner', 2], ['jasprit-bumrah', 18], ['trent-boult', 12.5], ['deepak-chahar', 9.25],
          ['karn-sharma', 0.5], ['ashwani-kumar', 0.3],
        ),
      },
      {
        teamId: 'rcb',
        ownerName: 'Meera',
        purchases: buys(
          ['phil-salt', 11.5], ['jitesh-sharma', 11], ['virat-kohli', 21], ['rajat-patidar', 11],
          ['tim-david', 3], ['devdutt-padikkal', 2], ['liam-livingstone', 8.75], ['krunal-pandya', 5.75],
          ['romario-shepherd', 1.5], ['swapnil-singh', 0.5], ['josh-hazlewood', 12.5], ['bhuvneshwar-kumar', 10.75],
          ['yash-dayal', 5], ['suyash-sharma', 2.6],
        ),
      },
      {
        teamId: 'kkr',
        ownerName: 'Kabir',
        purchases: buys(
          ['quinton-de-kock', 3.6], ['rahmanullah-gurbaz', 2], ['rinku-singh', 13], ['ajinkya-rahane', 1.5],
          ['angkrish-raghuvanshi', 3], ['sunil-narine', 12], ['andre-russell', 12], ['ramandeep-singh', 4],
          ['venkatesh-iyer', 23.75], ['varun-chakaravarthy', 12], ['harshit-rana', 4], ['anrich-nortje', 6.5],
          ['vaibhav-arora', 1.8], ['spencer-johnson', 2.8],
        ),
      },
      {
        teamId: 'srh',
        ownerName: 'Rohan',
        purchases: buys(
          ['heinrich-klaasen', 23], ['ishan-kishan', 11.25], ['travis-head', 14], ['abhinav-manohar', 3.2],
          ['aniket-verma', 0.3], ['abhishek-sharma', 14], ['nitish-kumar-reddy', 6], ['kamindu-mendis', 0.75],
          ['pat-cummins', 18], ['mohammed-shami', 10], ['harshal-patel', 8], ['adam-zampa', 2.4],
          ['rahul-chahar', 3.2],
        ),
      },
      {
        teamId: 'rr',
        ownerName: 'Ananya',
        purchases: buys(
          ['sanju-samson', 18], ['dhruv-jurel', 14], ['yashasvi-jaiswal', 18], ['shimron-hetmyer', 11],
          ['nitish-rana', 4.2], ['shubham-dubey', 0.8], ['vaibhav-suryavanshi', 1.1], ['riyan-parag', 14],
          ['wanindu-hasaranga', 5.25], ['jofra-archer', 12.5], ['sandeep-sharma', 4], ['maheesh-theekshana', 4.4],
          ['tushar-deshpande', 6.5],
        ),
      },
      {
        teamId: 'gt',
        ownerName: 'Dev',
        purchases: buys(
          ['jos-buttler', 15.75], ['anuj-rawat', 0.3], ['shubman-gill', 16.5], ['sai-sudharsan', 8.5],
          ['shahrukh-khan', 4], ['glenn-phillips', 2], ['rahul-tewatia', 4], ['washington-sundar', 3.2],
          ['rashid-khan', 18], ['mohammed-siraj', 12.25], ['kagiso-rabada', 10.75], ['prasidh-krishna', 9.5],
          ['sai-kishore', 2], ['gerald-coetzee', 2.4],
        ),
      },
      {
        teamId: 'dc',
        ownerName: 'Ishaan',
        purchases: buys(
          ['kl-rahul', 14], ['tristan-stubbs', 10], ['abishek-porel', 4], ['jake-fraser-mcgurk', 9],
          ['faf-du-plessis', 2], ['ashutosh-sharma', 3.8], ['sameer-rizvi', 0.95], ['karun-nair', 0.5],
          ['axar-patel', 16.5], ['kuldeep-yadav', 13.25], ['mitchell-starc', 11.75], ['t-natarajan', 10.75],
          ['mukesh-kumar', 8], ['mohit-sharma', 2.2],
        ),
      },
      {
        teamId: 'pbks',
        ownerName: 'Priya',
        purchases: buys(
          ['prabhsimran-singh', 4], ['josh-inglis', 2.6], ['vishnu-vinod', 0.95], ['shreyas-iyer', 26.75],
          ['shashank-singh', 5.5], ['nehal-wadhera', 4.2], ['marcus-stoinis', 11], ['glenn-maxwell', 4.2],
          ['marco-jansen', 7], ['harpreet-brar', 1.5], ['arshdeep-singh', 18], ['yuzvendra-chahal', 18],
          ['lockie-ferguson', 2],
        ),
      },
      {
        teamId: 'lsg',
        ownerName: 'Sahil',
        purchases: buys(
          ['rishabh-pant', 27], ['nicholas-pooran', 21], ['ayush-badoni', 4], ['david-miller', 7.5],
          ['aiden-markram', 2], ['abdul-samad', 4.2], ['mitchell-marsh', 3.4], ['shahbaz-ahmed', 2.4],
          ['mayank-yadav', 11], ['ravi-bishnoi', 11], ['avesh-khan', 9.75], ['mohsin-khan', 4],
          ['akash-deep', 8],
        ),
      },
    ],
  },
];

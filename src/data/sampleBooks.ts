import { Book } from '../types';

export const SAMPLE_PUBLIC_DOMAIN_BOOKS: Book[] = [
  {
    id: 'pd-meditations',
    title: 'Meditations',
    author: 'Marcus Aurelius (Trans. George Long)',
    format: 'builtin',
    language: 'English',
    description:
      'Personal reflections of Roman Emperor Marcus Aurelius on Stoic philosophy, resilience, clarity of mind, and service to humanity. Public Domain.',
    coverVariant: 'blue',
    coverImageUrl: 'https://i.postimg.cc/rK82FySR/Meditations-A-Roman-Sage-at-Sunset.png',
    featured: true,
    isPublicDomain: true,
    createdAt: '2026-01-10T09:00:00Z',
    chapters: [
      {
        id: 'med-ch-1',
        title: 'Book I: Debts and Lessons',
        orderIndex: 0,
        content:
          'From my grandfather Verus I learned good morals and the government of my temper. From the reputation and remembrance of my father, modesty and a manly character. From my mother, piety and beneficence, and abstinence, not only from evil deeds, but even from evil thoughts; and further, simplicity in my way of living, far removed from the habits of the rich.\n\nFrom my governor, to be neither of the green nor of the blue party at the games in the Circus, nor a partisan either of the Parmularius or the Scutarius at the gladiators fights; from him too I learned endurance of labor, and to want little, and to work with my own hands, and not to meddle with other people affairs, and not to be ready to listen to slander.',
      },
      {
        id: 'med-ch-2',
        title: 'Book II: On Morning Resolve',
        orderIndex: 1,
        content:
          'Begin the morning by saying to yourself, I shall meet with the busybody, the ungrateful, arrogant, deceitful, envious, unsocial. All these things happen to them by reason of their ignorance of what is good and evil. But I who have seen the nature of the good that it is beautiful, and of the bad that it is ugly, and the nature of him who does wrong, that it is akin to me, not only of the same blood or seed, but that it participates in the same intelligence and the same portion of the divinity, I can neither be injured by any of them, for no one can fix on me what is ugly, nor can I be angry with my kinsman, nor hate him.\n\nWe are made for cooperation, like feet, like hands, like eyelids, like the rows of the upper and lower teeth. To act against one another then is contrary to nature; and it is acting against one another to be vexed and to turn away.',
      },
      {
        id: 'med-ch-3',
        title: 'Book IV: The Inner Citadel',
        orderIndex: 2,
        content:
          'Men seek retreats for themselves, houses in the country, seashores, and mountains; and you too are wont to desire such things very much. But this is altogether a mark of the most common sort of men, for it is in your power whenever you shall choose to retire into yourself. For nowhere either with more quiet or more freedom from trouble does a man retire than into his own soul, particularly when he has within him such thoughts that by looking into them he is immediately in perfect tranquility.\n\nThe universe is transformation: life is opinion. Waste no more time arguing about what a good person should be. Be one.',
      },
    ],
  },
  {
    id: 'pd-aesop',
    title: "Aesop's Fables",
    author: 'Aesop (Classic Public Domain Edition)',
    format: 'builtin',
    language: 'English',
    description:
      'Timeless short moral tales shared across continents and translated into hundreds of languages for listeners of every age. Public Domain.',
    coverVariant: 'orange',
    coverImageUrl: 'https://i.postimg.cc/MfYkbg87/Aesop-s-Fables-Classic-Animal-Tales.png',
    featured: true,
    isPublicDomain: true,
    createdAt: '2026-01-12T10:30:00Z',
    chapters: [
      {
        id: 'aesop-ch-1',
        title: 'The Tortoise and the Hare',
        orderIndex: 0,
        content:
          'A Hare was making fun of the Tortoise one day for being so slow. Do you ever get anywhere? he asked with a mocking laugh. Yes, replied the Tortoise, and I get there sooner than you think. I will run you a race and prove it.\n\nThe Hare was much amused at the idea of running a race with the Tortoise, but for the fun of the thing he agreed. So the Fox, who had consented to act as judge, marked the distance and started the runners off. The Hare was soon far out of sight, and to make the Tortoise feel very deeply how ridiculous it was for him to try a race with a Hare, he lay down beside the course to take a nap until the Tortoise should catch up.\n\nThe Tortoise meanwhile kept going slowly but steadily, and, after a time, passed the place where the Hare was sleeping. But the Hare slept on very peacefully; and when at last he did wake up, the Tortoise was near the goal. The Hare now ran his swiftest, but he could not overtake the Tortoise in time. Slow and steady wins the race.',
      },
      {
        id: 'aesop-ch-2',
        title: 'The Lion and the Mouse',
        orderIndex: 1,
        content:
          'A Lion lay asleep in the forest, his great head resting on his paws. A timid little Mouse came upon him unexpectedly, and in her fright and haste to get away, ran across the Lion nose. Roused from his nap, the Lion laid his huge paw angrily on the tiny creature to kill her.\n\nSpare me! begged the poor Mouse. Please let me go and some day I will surely repay you. The Lion was much amused to think that a Mouse could ever help him. But he was generous and finally let the Mouse go.\n\nSome days later, while stalking his prey in the forest, the Lion was caught in the toils of a hunter net. Unable to free himself, he filled the forest with his angry roaring. The Mouse knew the voice and quickly found the Lion struggling in the net. Running to one of the great ropes that bound him, she gnawed it until it parted, and soon the Lion was free. Little friends may prove great friends.',
      },
      {
        id: 'aesop-ch-3',
        title: 'The Wind and the Sun',
        orderIndex: 2,
        content:
          'The North Wind and the Sun were disputing which was the stronger, when a traveler came along wrapped in a warm cloak. They agreed that the one who first succeeded in making the traveler take his cloak off should be considered stronger than the other.\n\nThen the North Wind blew as hard as he could, but the more he blew the more closely did the traveler fold his cloak around him; and at last the North Wind gave up the attempt. Then the Sun shined out warmly, and immediately the traveler took off his cloak. And so the North Wind was obliged to confess that the Sun was the stronger of the two. Gentleness and kind persuasion win where force and bluster fail.',
      },
    ],
  },
  {
    id: 'pd-art-of-war',
    title: 'The Art of War',
    author: 'Sun Tzu (Trans. Lionel Giles)',
    format: 'builtin',
    language: 'English',
    description:
      'Classical Chinese treatise on strategy, foresight, adaptability, and preparation. Translated into English in the Public Domain.',
    coverVariant: 'purple',
    coverImageUrl: 'https://i.postimg.cc/CdCVgnfC/The-Art-of-War-Timeless-Strategy.png',
    featured: true,
    isPublicDomain: true,
    createdAt: '2026-01-14T14:00:00Z',
    chapters: [
      {
        id: 'aow-ch-1',
        title: 'Chapter I: Laying Plans',
        orderIndex: 0,
        content:
          'Sun Tzu said: The art of war is of vital importance to the State. It is a matter of life and death, a road either to safety or to ruin. Hence it is a subject of inquiry which can on no account be neglected.\n\nThe art of war, then, is governed by five constant factors, to be taken into account in one deliberations, when seeking to determine the conditions obtaining in the field. These are: The Moral Law; Heaven; Earth; The Commander; Method and discipline. Every general has heard of these five heads: he who knows them will be victorious; he who knows them not will fail.',
      },
      {
        id: 'aow-ch-2',
        title: 'Chapter III: Attack by Stratagem',
        orderIndex: 1,
        content:
          'In the practical art of war, the best thing of all is to take the enemy country whole and intact; to shatter and destroy it is not so good. Hence to fight and conquer in all your battles is not supreme excellence; supreme excellence consists in breaking the enemy resistance without fighting.\n\nKnow the enemy and know yourself; in a hundred battles you will never be in peril. When you are ignorant of the enemy but know yourself, your chances of winning or losing are equal. If ignorant both of your enemy and of yourself, you are certain in every battle to be in peril.',
      },
    ],
  },
];

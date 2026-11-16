// src/lib/sample/facts.ts — the text every sample document is assembled from: one definition, four key points and one
// worked example for each of the 27 starter concepts. Real study content, so search (R9) and suggestions (R10) have real signal.
//
// Writing rules (tested in datasets.test.ts):
//  · `summary` and at least one point name the concept, so a document about a concept is recognisably about it.
//  · The phrases reserved for the ten search cases (SEARCH_CASES in datasets/course.ts) never appear here; they live only in
//    the `focus` paragraph of the one file each query must find.
import type { Id } from '@/lib/model/types'

export interface ConceptFacts {
  summary: string
  points: [string, string, string, string]
  example: string
}

export const CONCEPT_FACTS: Record<Id, ConceptFacts> = {
  /* ── Algorithms ── */
  c_graph: {
    summary:
      'Graph theory describes a problem as nodes joined by edges, so that the connections can be studied on their own.',
    points: [
      'A graph can be directed or undirected, and its edges may carry weights such as distance or cost.',
      'An adjacency list stores, for every node, the neighbours it connects to; an adjacency matrix stores one cell for every pair of nodes.',
      'The degree of a node counts its edges, and a path is a sequence of edges that leads from one node to another.',
      'Trees are connected graphs without cycles, which is why many graph theory results start from them.',
    ],
    example:
      'Model a campus as a graph: buildings are nodes, walkways are edges, and the adjacency list of the library names every building one walkway away.',
  },
  c_bfs: {
    summary:
      'Breadth-first search (BFS) explores a graph one level at a time, visiting every neighbour of the start node before moving further away.',
    points: [
      'BFS keeps the frontier in a FIFO queue: nodes leave the queue in the order they were discovered.',
      'Because BFS reaches nodes in order of distance, the first visit to a node follows a path with the fewest edges.',
      'Marking each node as visited when it enters the queue keeps BFS from exploring it twice, for a running time of O(V + E).',
      'The levels that breadth-first search produces form a tree rooted at the start node.',
    ],
    example:
      'Start BFS at node A with neighbours B and C: the queue holds B, C; when B is taken out, its unvisited neighbours join the back of the queue, so level two is explored only after level one is finished.',
  },
  c_dfs: {
    summary:
      'Depth-first search (DFS) follows one path as far as it can before backing up to try the next branch.',
    points: [
      'DFS is written with recursion or an explicit stack, and it visits every node and edge once: O(V + E).',
      'The order in which DFS enters and leaves nodes reveals back edges, and a back edge means the graph has a cycle.',
      'Depth-first search labels the connected components of a graph in a single pass.',
      'In a maze, DFS behaves like keeping one hand on the wall: go deeper until a dead end, then backtrack.',
    ],
    example:
      'Run DFS from node A: it dives A, B, D, reaches a dead end, backtracks to B, and only then tries E; the stack always holds the path from the start to the current node.',
  },
  c_sorting: {
    summary:
      'Sorting puts records into a meaningful order so that searching, grouping and comparing become easy.',
    points: [
      'Comparison sorting cannot beat O(n log n) comparisons in the worst case.',
      'A stable sorting algorithm keeps equal keys in their original order, which matters when sorting by several columns.',
      'Insertion sort is quick on short or nearly sorted input, while heap sort guarantees O(n log n) without extra memory.',
      'Choosing the pivot well is what makes quick sort fast in practice.',
    ],
    example:
      'To sort exam scripts by surname, split the pile, sort each half, then merge by repeatedly taking the smaller front script.',
  },
  c_shortest: {
    summary: 'A shortest path is the route between two nodes with the smallest total edge weight.',
    points: [
      'Shortest path algorithms keep a tentative distance for every node and improve it by relaxing edges.',
      'On an unweighted graph the shortest path simply uses the fewest edges.',
      'Storing the predecessor of every node lets the shortest path be rebuilt backwards from the destination.',
      'The single-source version finds shortest paths from one start node to every other node.',
    ],
    example:
      'From home to campus the route by the bridge costs 4 + 3 and the route by the tunnel costs 2 + 6, so the shortest path uses the bridge with total weight 7.',
  },
  c_greedy: {
    summary:
      'A greedy algorithm builds a solution step by step, always taking the option that looks best right now.',
    points: [
      'Greedy choices are never undone, so a greedy algorithm is usually simple and fast.',
      'A greedy strategy is only correct when a locally best choice can always be extended to a globally best solution.',
      'An exchange argument is the usual proof that a greedy algorithm is optimal.',
      'Making change with the largest coin first is greedy, and it fails for some coin systems.',
    ],
    example:
      'To schedule the most lectures in one room, repeatedly pick the lecture that finishes earliest and discard every lecture that overlaps it.',
  },
  c_bellman: {
    summary:
      'The Bellman–Ford algorithm finds shortest paths from one source even when some edge weights are negative.',
    points: [
      'Bellman–Ford relaxes every edge of the graph, and repeats that sweep V − 1 times.',
      'Its running time is O(V · E): slower than the fastest alternatives, but more general.',
      'After V − 1 sweeps every distance is final, because a shortest path uses at most V − 1 edges.',
      'Bellman–Ford is the basis of distance-vector routing between network routers.',
    ],
    example:
      'With edges A→B of weight 4, A→C of weight 5 and C→B of weight −3, the first sweep sets B to 4 and the second lowers it to 2 through C.',
  },
  c_dijkstra: {
    summary:
      'Dijkstra’s algorithm finds shortest paths from one source when every edge weight is non-negative.',
    points: [
      'Dijkstra repeatedly settles the unsettled node with the smallest tentative distance and relaxes its outgoing edges.',
      'Once Dijkstra settles a node its distance never changes, which is why negative edge weights break the algorithm.',
      'With a binary heap, Dijkstra’s algorithm runs in O((V + E) log V).',
      'Dijkstra’s algorithm is a greedy method: it commits to the closest node at every step.',
    ],
    example:
      'From A with edges A→B 2, A→C 5 and B→C 1, Dijkstra settles B at distance 2 first and then reaches C at distance 3 instead of 5.',
  },

  /* ── Biology ── */
  c_bio_0: {
    summary: 'Biology is the study of living things, from single molecules to whole ecosystems.',
    points: [
      'All organisms are made of cells, use energy, respond to their surroundings and reproduce.',
      'Biology is organised in levels: molecules, cells, tissues, organs, organisms, populations and ecosystems.',
      'The scientific method in biology moves from observation to hypothesis, experiment and conclusion.',
      'Homeostasis keeps the internal conditions of an organism stable while the outside world changes.',
    ],
    example:
      'A fever is homeostasis at work: the body raises its temperature set point to slow down an infection and returns to normal afterwards.',
  },
  c_bio_1: {
    summary: 'Cell biology explains how cells are built, how they get energy and how they divide.',
    points: [
      'The cell membrane is a phospholipid bilayer that controls what enters and leaves the cell.',
      'Prokaryotic cells have no nucleus, while eukaryotic cells keep their DNA inside one.',
      'The cell cycle alternates between growth and division; mitosis produces two identical daughter cells.',
      'Cell biology relies on microscopes, because most cells are far smaller than the eye can see.',
    ],
    example:
      'A plant cell placed in salt water loses water through its membrane by osmosis and shrinks away from the cell wall.',
  },
  c_bio_2: {
    summary: 'Genetics studies how traits are stored in genes and passed from parents to offspring.',
    points: [
      'A gene can exist in different versions called alleles; a dominant allele hides a recessive one.',
      'Mendel’s crosses with pea plants showed that traits are inherited as separate units.',
      'A Punnett square predicts the ratio of genotypes among the offspring of a cross.',
      'In genetics the genotype is the set of alleles, and the phenotype is the trait that can be observed.',
    ],
    example:
      'Crossing two heterozygous pea plants (Aa × Aa) gives offspring in a 1 : 2 : 1 genotype ratio and a 3 : 1 phenotype ratio.',
  },
  c_bio_3: {
    summary: 'Ecology studies how organisms interact with each other and with their environment.',
    points: [
      'A population is all the individuals of one species in an area, and its size is limited by the carrying capacity.',
      'Competition, predation and symbiosis are the main interactions that ecology describes between species.',
      'Field ecology depends on sampling: quadrats and transects estimate how many organisms live in a habitat.',
      'Abiotic factors such as temperature, water and light shape where each species can live.',
    ],
    example:
      'Counting daisies in ten random quadrats of one square metre and scaling up estimates the population of a whole field.',
  },
  c_bio_4: {
    summary: 'Cellular respiration breaks down glucose to release energy that the cell stores as ATP.',
    points: [
      'Glycolysis splits glucose into two molecules of pyruvate in the cytoplasm.',
      'The Krebs cycle finishes the breakdown inside the mitochondria and releases carbon dioxide.',
      'Aerobic cellular respiration needs oxygen and yields far more ATP than fermentation.',
      'Without oxygen, muscle cells switch to lactic acid fermentation.',
    ],
    example:
      'One glucose molecule yields a net of two ATP from glycolysis, but about thirty when respiration continues with oxygen.',
  },
  c_bio_5: {
    summary: 'Photosynthesis uses sunlight to turn water and carbon dioxide into sugar and oxygen.',
    points: [
      'Chlorophyll in the chloroplasts absorbs red and blue light and reflects green.',
      'The light reactions of photosynthesis split water and release oxygen.',
      'The Calvin cycle uses ATP and NADPH to fix carbon dioxide into sugar.',
      'Leaves take in carbon dioxide through stomata, small pores that also let water vapour escape.',
    ],
    example:
      'A water plant under a bright lamp releases oxygen bubbles faster than in dim light, because the rate of photosynthesis rises with light intensity.',
  },
  c_bio_6: {
    summary: 'DNA is a double helix that stores genetic instructions in the order of its base pairs.',
    points: [
      'In DNA, adenine pairs with thymine and guanine pairs with cytosine.',
      'DNA replication is semi-conservative: each new double helix keeps one original strand.',
      'The enzyme helicase unzips the DNA strands, and DNA polymerase adds the matching nucleotides.',
      'A mutation is a change in the DNA sequence, and it can alter the protein that a gene codes for.',
    ],
    example: 'If one strand reads ATGC, base pairing fixes the other strand as TACG.',
  },
  c_bio_7: {
    summary: 'RNA carries genetic code from DNA to the ribosomes, where it is read to build proteins.',
    points: [
      'RNA is single-stranded and uses uracil where DNA uses thymine.',
      'Transcription copies a gene into messenger RNA inside the nucleus.',
      'Transfer RNA brings amino acids to the ribosome and matches them to codons.',
      'Before it leaves the nucleus, messenger RNA is spliced to remove introns.',
    ],
    example: 'The DNA template TAC is transcribed into the RNA codon AUG, the start signal for translation.',
  },
  c_bio_8: {
    summary: 'Evolution is the change of inherited traits in a population over many generations.',
    points: [
      'Natural selection favours individuals whose traits help them survive and reproduce.',
      'Variation arises from mutation and from the shuffling of genes in sexual reproduction.',
      'Fossils, comparative anatomy and DNA sequences are all evidence for evolution.',
      'Speciation happens when populations become isolated and can no longer interbreed.',
    ],
    example:
      'Bacteria exposed to an antibiotic evolve resistance: the few resistant cells survive, multiply and soon dominate the population.',
  },
  c_bio_9: {
    summary: 'Proteins are chains of amino acids that fold into the working machinery of the cell.',
    points: [
      'The sequence of amino acids is the primary structure of a protein, and it decides how the chain folds.',
      'Enzymes are proteins that speed up reactions by lowering the activation energy.',
      'Heat or a change in pH can denature a protein, so that it loses its shape and its function.',
      'Translation builds proteins at the ribosome, one amino acid for every codon.',
    ],
    example:
      'The enzyme amylase in saliva breaks starch into sugar, which is why bread tastes sweeter the longer it is chewed.',
  },
  c_bio_10: {
    summary: 'Organelles are specialised compartments that divide the work inside a eukaryotic cell.',
    points: [
      'The nucleus stores the DNA, and the mitochondria release energy.',
      'Ribosomes on the rough endoplasmic reticulum build proteins, and the Golgi apparatus packages them.',
      'Lysosomes are organelles that digest worn-out parts of the cell.',
      'Plant cells have extra organelles: chloroplasts, a large vacuole and a cell wall around the membrane.',
    ],
    example: 'A muscle cell contains thousands of mitochondria because it needs a constant supply of energy.',
  },
  c_bio_11: {
    summary:
      'An ecosystem is a community of species together with the energy and nutrients that flow between them.',
    points: [
      'Energy enters most ecosystems through producers and moves up a food chain to consumers.',
      'Only about ten percent of the energy passes from one trophic level to the next.',
      'Decomposers return nutrients to the soil, closing the carbon and nitrogen cycles.',
      'Removing a keystone species can change an entire ecosystem.',
    ],
    example:
      'When wolves returned to Yellowstone, elk grazed less along the rivers and willow trees recovered: one predator reshaped the ecosystem.',
  },

  /* ── HCI ── */
  c_hci_0: {
    summary:
      'Human–computer interaction (HCI) studies how people understand, use and experience interactive technology.',
    points: [
      'HCI combines computer science, psychology and design.',
      'User-centred design repeats a cycle of understanding users, designing, building and testing.',
      'Usability is measured by effectiveness, efficiency and satisfaction.',
      'A good interface matches the mental model that people already have of a task.',
    ],
    example:
      'A door with a flat plate invites a push and a door with a handle invites a pull: human–computer interaction looks for the same clarity on screen.',
  },
  c_hci_1: {
    summary: 'User research finds out what people need before anything is designed.',
    points: [
      'Semi-structured interviews follow a guide but leave room for the participant’s own stories.',
      'Contextual observation watches people work in their real environment.',
      'Surveys reach many users, while interviews explain the reasons behind their answers.',
      'Research findings are condensed into personas and journey maps that the whole team can share.',
    ],
    example:
      'After eight research interviews with first-year students, sticky notes are grouped into an affinity diagram to find the common problems.',
  },
  c_hci_2: {
    summary: 'Prototyping turns an idea into something people can try before it is built.',
    points: [
      'Low-fidelity prototypes are quick sketches; high-fidelity prototypes look and behave like the product.',
      'A wireframe shows layout and structure without colour or final copy.',
      'Cheap prototypes make it easy to throw away a weak idea early.',
      'Prototyping several alternatives side by side leads to better feedback than polishing one.',
    ],
    example:
      'A paper prototype of a ticket machine lets a tester press drawn buttons while a teammate swaps the screens by hand.',
  },
  c_hci_3: {
    summary: 'Usability testing watches real participants attempt real tasks to find where a design fails.',
    points: [
      'Five participants are usually enough to reveal most serious usability problems.',
      'A test plan lists the tasks, the success criteria and what will be measured.',
      'The moderator of a usability test observes and takes notes but does not help.',
      'Task completion rate and time on task are common usability testing measures.',
    ],
    example:
      'In a usability test of a library site, three of five participants could not find the opening hours, so the link was moved to the header.',
  },
  c_hci_4: {
    summary: 'Interaction design shapes how an interface behaves, responds and gives feedback.',
    points: [
      'An affordance suggests how a control can be used, and a signifier makes that visible.',
      'Every action needs immediate feedback so people know that the system has responded.',
      'Consistent interaction patterns let people reuse what they have already learned.',
      'Good interaction design prevents errors with constraints and makes them easy to undo.',
    ],
    example:
      'A greyed-out Send button that turns blue once the form is valid tells the user what to do next without a word.',
  },
  c_hci_5: {
    summary:
      'Accessibility means that people with disabilities can perceive, operate and understand an interface.',
    points: [
      'Text needs a contrast ratio of at least 4.5 : 1 against its background to meet WCAG AA.',
      'Every function must work with the keyboard alone, with a visible focus indicator.',
      'Images need text alternatives, and form fields need labels that assistive technology can announce.',
      'Accessibility helps everyone: captions are useful in a noisy room as well as for deaf users.',
    ],
    example:
      'Navy text on a mint background reaches a contrast ratio of 11 : 1, comfortably above the accessibility minimum.',
  },
  c_hci_6: {
    summary: 'Evaluation judges a design against heuristics, metrics and the goals of its users.',
    points: [
      'In a heuristic evaluation, experts inspect an interface against principles such as Nielsen’s ten heuristics.',
      'Formative evaluation improves a design in progress, and summative evaluation measures the finished one.',
      'The System Usability Scale turns ten questionnaire answers into a score out of 100.',
      'An evaluation should rate the severity of each problem so that the team can prioritise.',
    ],
    example:
      'Three evaluators working alone found 21 problems in a booking form; merging their lists removed the duplicates and left 14.',
  },
}

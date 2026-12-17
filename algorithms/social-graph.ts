/**
 * Social Network Graph & Edge Classification Algorithms
 *
 * Models members and organizations as vertices V with directed edges (blocks,
 * follows, pending requests) and symmetric undirected edges (accepted connections).
 * Runs in O(|E| + |V|) time using adjacency HashMaps and HashSets.
 */

export type ConnectionEdgeStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

export type ConnectionEdge = {
  id: string;
  requester_id: string;
  recipient_id: string;
  status: ConnectionEdgeStatus;
};

export type BlockEdge = {
  blocker_id: string;
  blocked_id: string;
};

export type ClassifiedMemberEdges = {
  connectedIds: string[];
  connectedSet: Set<string>;
  pendingOutgoingSet: Set<string>;
  pendingOrConnectedSet: Set<string>;
  connectionByPeer: Map<
    string,
    { id: string; status: 'pending_outgoing' | 'pending_incoming' | 'accepted' }
  >;
};

/**
 * Scans all connection edges incident to `viewerId` in a single O(|E|) pass to
 * partition accepted undirected neighbors vs directed pending edges.
 */
export function classifyMemberEdges(
  viewerId: string,
  edges: readonly ConnectionEdge[],
): ClassifiedMemberEdges {
  const connectedSet = new Set<string>();
  const pendingOutgoingSet = new Set<string>();
  const pendingOrConnectedSet = new Set<string>();
  const connectionByPeer = new Map<
    string,
    { id: string; status: 'pending_outgoing' | 'pending_incoming' | 'accepted' }
  >();

  for (const edge of edges) {
    if (edge.status !== 'pending' && edge.status !== 'accepted') continue;
    const peerId = edge.requester_id === viewerId ? edge.recipient_id : edge.requester_id;
    pendingOrConnectedSet.add(peerId);

    if (edge.status === 'accepted') {
      connectedSet.add(peerId);
      connectionByPeer.set(peerId, { id: edge.id, status: 'accepted' });
    } else if (edge.requester_id === viewerId) {
      pendingOutgoingSet.add(peerId);
      connectionByPeer.set(peerId, { id: edge.id, status: 'pending_outgoing' });
    } else {
      connectionByPeer.set(peerId, { id: edge.id, status: 'pending_incoming' });
    }
  }

  return {
    connectedIds: Array.from(connectedSet),
    connectedSet,
    pendingOutgoingSet,
    pendingOrConnectedSet,
    connectionByPeer,
  };
}

/**
 * Extracts all blocked neighbor vertex IDs in O(|B|) time using a `Set`
 * regardless of edge direction (`blocker -> blocked` or `blocked -> blocker`).
 */
export function buildBlockedVertexSet(
  viewerId: string,
  blocks: readonly BlockEdge[],
): Set<string> {
  const blocked = new Set<string>();
  for (const edge of blocks) {
    blocked.add(edge.blocker_id === viewerId ? edge.blocked_id : edge.blocker_id);
  }
  return blocked;
}

/**
 * Computes pairwise reachability & block direction between viewer and a target vertex in O(|B|).
 */
export function analyzeBlockRelation(
  viewerId: string,
  targetId: string,
  blocks: readonly BlockEdge[],
): { viewerBlockedTarget: boolean; targetBlockedViewer: boolean; isBlocked: boolean } {
  let viewerBlockedTarget = false;
  let targetBlockedViewer = false;

  for (const edge of blocks) {
    if (edge.blocker_id === viewerId && edge.blocked_id === targetId) {
      viewerBlockedTarget = true;
    } else if (edge.blocker_id === targetId && edge.blocked_id === viewerId) {
      targetBlockedViewer = true;
    }
  }

  return {
    viewerBlockedTarget,
    targetBlockedViewer,
    isBlocked: viewerBlockedTarget || targetBlockedViewer,
  };
}

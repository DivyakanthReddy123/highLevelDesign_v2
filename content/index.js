/**
 * Content registry. Order here is the order learners see:
 * modules follow the learning path; designs are grouped by category in the UI.
 * To add content: create the file, import it here, run `npm run validate`.
 */
export { SOURCES as sources, SOURCE_ORDER as sourceOrder } from './sources.js';

import interviewMethod from './fundamentals/01-interview-method.js';
import estimation from './fundamentals/02-estimation.js';
import scalingFoundations from './fundamentals/03-scaling-foundations.js';
import caching from './fundamentals/04-caching.js';
import databases from './fundamentals/05-databases.js';
import replication from './fundamentals/06-replication.js';
import partitioning from './fundamentals/07-partitioning.js';
import transactionsConsistency from './fundamentals/08-transactions-consistency.js';
import distributedSystems from './fundamentals/09-distributed-systems.js';
import messagingStreaming from './fundamentals/10-messaging-streaming.js';
import reliability from './fundamentals/11-reliability.js';
import apisRealtime from './fundamentals/12-apis-realtime.js';
import security from './fundamentals/13-security.js';
import operations from './fundamentals/14-operations.js';
import patterns from './fundamentals/15-patterns.js';

import * as urlShortener from './designs/url-shortener.js';
import * as rateLimiter from './designs/rate-limiter.js';
import * as uniqueIdGenerator from './designs/unique-id-generator.js';
import * as keyValueStore from './designs/key-value-store.js';
import * as distributedMessageQueue from './designs/distributed-message-queue.js';
import * as metricsMonitoring from './designs/metrics-monitoring.js';
import * as distributedEmail from './designs/distributed-email.js';
import * as newsFeed from './designs/news-feed.js';
import * as chatSystem from './designs/chat-system.js';
import * as notificationSystem from './designs/notification-system.js';
import * as searchAutocomplete from './designs/search-autocomplete.js';
import * as webCrawler from './designs/web-crawler.js';
import * as craigslist from './designs/craigslist.js';
import * as youtube from './designs/youtube.js';
import * as googleDrive from './designs/google-drive.js';
import * as photoSharing from './designs/photo-sharing.js';
import * as s3ObjectStorage from './designs/s3-object-storage.js';
import * as contentDeliveryNetwork from './designs/content-delivery-network.js';
import * as proximityService from './designs/proximity-service.js';
import * as nearbyFriends from './designs/nearby-friends.js';
import * as googleMaps from './designs/google-maps.js';
import * as gamingLeaderboard from './designs/gaming-leaderboard.js';
import * as adClickAggregation from './designs/ad-click-aggregation.js';
import * as topKDashboard from './designs/top-k-dashboard.js';
import * as batchAuditing from './designs/batch-auditing.js';
import * as hotelReservation from './designs/hotel-reservation.js';
import * as paymentSystem from './designs/payment-system.js';
import * as digitalWallet from './designs/digital-wallet.js';
import * as stockExchange from './designs/stock-exchange.js';
import * as checkoutWorkflow from './designs/checkout-workflow.js';

export const modules = [
  interviewMethod,
  estimation,
  scalingFoundations,
  caching,
  databases,
  replication,
  partitioning,
  transactionsConsistency,
  distributedSystems,
  messagingStreaming,
  reliability,
  apisRealtime,
  security,
  operations,
  patterns,
];

export const categories = [
  { id: 'web-social', title: 'Web & Social' },
  { id: 'media-files', title: 'Media & Files' },
  { id: 'location', title: 'Location' },
  { id: 'infrastructure', title: 'Infrastructure' },
  { id: 'data-analytics', title: 'Data & Analytics' },
  { id: 'money-booking', title: 'Money & Booking' },
];

export const designs = [
  urlShortener,
  rateLimiter,
  uniqueIdGenerator,
  keyValueStore,
  distributedMessageQueue,
  metricsMonitoring,
  distributedEmail,
  newsFeed,
  chatSystem,
  notificationSystem,
  searchAutocomplete,
  webCrawler,
  craigslist,
  youtube,
  googleDrive,
  photoSharing,
  s3ObjectStorage,
  contentDeliveryNetwork,
  proximityService,
  nearbyFriends,
  googleMaps,
  gamingLeaderboard,
  adClickAggregation,
  topKDashboard,
  batchAuditing,
  hotelReservation,
  paymentSystem,
  digitalWallet,
  stockExchange,
  checkoutWorkflow,
];
